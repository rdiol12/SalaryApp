#!/usr/bin/env python3
"""
Pack certificate chain and private key material into the PRD1 container format
expected by prd-store.js (magic "PRD1" + big-endian uint32 lengths for
metadata JSON, certificate chain, and private key).

Requires `cryptography` for packaging so unvalidated key/cert material is
not silently written into a PRD1 container.
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from pathlib import Path
from typing import Any

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa

PRD_MAGIC = b"PRD1"


def normalize_certificates(raw_certs: list[bytes], allow_single_cert: bool = False) -> tuple[bytes, dict[str, Any]]:
    if not raw_certs:
        raise ValueError("At least one certificate file is required.")

    certs_der: list[bytes] = []
    parsed_certs: list[x509.Certificate] = []
    cert_normalized_from_pem = False

    for blob in raw_certs:
        if not blob:
            raise ValueError("Encountered an empty certificate file.")
        if b"-----BEGIN " in blob:
            cert_normalized_from_pem = True
            loaded = x509.load_pem_x509_certificates(blob)
            if not loaded:
                raise ValueError("No valid PEM X.509 certificates found.")
            for cert in loaded:
                parsed_certs.append(cert)
                certs_der.append(cert.public_bytes(serialization.Encoding.DER))
        else:
            cert = x509.load_der_x509_certificate(blob)
            parsed_certs.append(cert)
            certs_der.append(cert.public_bytes(serialization.Encoding.DER))

    warnings: list[str] = []
    chain_linkage_checked = False

    if len(parsed_certs) == 1:
        msg = "Only 1 certificate provided; full issuer/CA linkage cannot be checked."
        if not allow_single_cert:
            raise ValueError(msg + " Pass --allow-single-cert to override.")
        warnings.append(msg)
    else:
        broken = [
            idx
            for idx in range(len(parsed_certs) - 1)
            if parsed_certs[idx].issuer != parsed_certs[idx + 1].subject
        ]
        if broken:
            msg = f"Certificate issuer/subject linkage mismatch at index(es): {broken}."
            if not allow_single_cert:
                raise ValueError(msg + " Pass --allow-single-cert to override.")
            warnings.append(msg)
        else:
            chain_linkage_checked = True

    return b"".join(certs_der), {
        "certCount": len(certs_der),
        "certNormalizedFromPem": cert_normalized_from_pem,
        "chainLinkageChecked": chain_linkage_checked,
        "chainSignatureVerified": False,
        "leafDer": certs_der[0],
        "warnings": warnings,
    }


def normalize_private_key(raw_key: bytes, password: str | None = None) -> tuple[bytes, dict[str, Any]]:
    if not raw_key:
        raise ValueError("Private key file is empty.")
    pwd_bytes = password.encode("utf-8") if password is not None else None
    key_normalized_from_pem = b"-----BEGIN " in raw_key

    if key_normalized_from_pem:
        key_obj = serialization.load_pem_private_key(raw_key, password=pwd_bytes)
    else:
        key_obj = serialization.load_der_private_key(raw_key, password=pwd_bytes)

    if isinstance(key_obj, rsa.RSAPrivateKey):
        if key_obj.key_size < 2048:
            raise ValueError(f"Unsupported RSA key size: {key_obj.key_size} bits (minimum 2048).")
        key_info: dict[str, Any] = {"keyType": "RSA", "keySize": key_obj.key_size}
    elif isinstance(key_obj, ec.EllipticCurvePrivateKey):
        key_info = {"keyType": "EC", "curve": key_obj.curve.name}
    else:
        raise ValueError(f"Unsupported private key type: {type(key_obj).__name__}")

    der_pkcs8 = key_obj.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    return der_pkcs8, {
        **key_info,
        "keyNormalizedFromPem": key_normalized_from_pem,
    }


def verify_key_pair_match(leaf_cert_der: bytes, key_der: bytes) -> bool:
    cert = x509.load_der_x509_certificate(leaf_cert_der)
    key_obj = serialization.load_der_private_key(key_der, password=None)
    cert_pub = cert.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    key_pub = key_obj.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    if cert_pub != key_pub:
        raise ValueError("Leaf certificate public key does not match the provided private key.")
    return True


def build_prd_bytes(cert_chain_der: bytes, private_key_der: bytes, meta: dict[str, Any]) -> bytes:
    meta_bytes = json.dumps(meta, separators=(",", ":")).encode("utf-8")
    return b"".join(
        [
            PRD_MAGIC,
            struct.pack(">I", len(meta_bytes)),
            meta_bytes,
            struct.pack(">I", len(cert_chain_der)),
            cert_chain_der,
            struct.pack(">I", len(private_key_der)),
            private_key_der,
        ]
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate and pack PRD1 container.")
    parser.add_argument("--cert", nargs="+", required=True, help="Certificate files (leaf first).")
    parser.add_argument("--key", required=True, help="Private key file (PEM or DER).")
    parser.add_argument("--key-password", default=None, help="Optional key passphrase.")
    parser.add_argument("--out", default="device.prd", help="Output .prd path.")
    parser.add_argument("--allow-single-cert", action="store_true")
    parser.add_argument("--ack-not-official-prd", action="store_true")
    args = parser.parse_args()

    if not args.ack_not_official_prd:
        print(
            "PRD1 is a custom container format, not an official PlayReady provisioning bundle. "
            "Pass --ack-not-official-prd to proceed.",
            file=sys.stderr,
        )
        sys.exit(2)

    raw_certs = [Path(p).read_bytes() for p in args.cert]
    raw_key = Path(args.key).read_bytes()

    cert_der, cert_meta = normalize_certificates(raw_certs, allow_single_cert=args.allow_single_cert)
    key_der, key_meta = normalize_private_key(raw_key, password=args.key_password)
    leaf_der = cert_meta.pop("leafDer")
    warnings = cert_meta.pop("warnings", [])
    for w in warnings:
        print(f"WARNING: {w}", file=sys.stderr)

    key_matched = verify_key_pair_match(leaf_der, key_der)

    meta = {
        "container": "PRD1-custom",
        "certFiles": [Path(p).name for p in args.cert],
        "keyFile": Path(args.key).name,
        "keyPairVerified": key_matched,
        **cert_meta,
        **key_meta,
    }

    prd_bytes = build_prd_bytes(cert_der, key_der, meta)
    out_path = Path(args.out)
    out_path.write_bytes(prd_bytes)
    print(f"Wrote {out_path} ({len(prd_bytes)} bytes).")


if __name__ == "__main__":
    main()
