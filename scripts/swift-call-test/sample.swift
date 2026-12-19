public func addInts(_ a: Int, _ b: Int) -> Int { a + b }
public func mix(_ a: Int, _ x: Double, _ b: Int, _ y: Double) -> Double { Double(a) * x + Double(b) * y }
public func greet(_ name: String) -> String { "Hello, " + name + "! This is a long enough string to live on the heap." }
public func strLen(_ s: String) -> Int { s.utf8.count }

public func makeBig(_ n: Int) -> Big { Big(a: n, b: n + 1, c: n + 2, d: n + 3, e: n + 4) }
public func sumBig(_ b: Big) -> Int { b.a + b.b + b.c + b.d + b.e }
public struct Pt { public var x, y: Double }
public func scale(_ p: Pt, _ k: Double) -> Pt { Pt(x: p.x * k, y: p.y * k) }

public func fails(_ n: Int) throws -> Int { if n < 0 { throw Oops() }; return n * 2 }
public final class Counter {
  var n: Int
  public init(start: Int) { n = start }
  public func bump(by: Int) -> Int { n += by; return n }
}
public func describe<T: CustomStringConvertible>(_ v: T) -> String { "<" + v.description + ">" }
public func identity<T>(_ v: T) -> T { v }
public func many(_ a: Int, _ b: Int, _ c: Int, _ d: Int, _ e: Int, _ f: Int, _ g: Int, _ h: Int) -> Int { a+2*b+3*c+4*d+5*e+6*f+7*g+8*h }
public func flag(_ b: Bool, _ f: Float) -> Float { b ? f * 2 : 0 }
extension String { public func shout(_ times: Int) -> String { String(repeating: self.uppercased(), count: times) } }
public func pair(_ n: Int) -> (Int, String) { (n, "n=\(n)") }

public func slowAdd(_ a: Int, _ b: Int) async -> Int { try? await Task.sleep(nanoseconds: 200_000); return a + b }
public func slowGreet(_ name: String) async throws -> String { if name.isEmpty { throw Oops() }; await Task.yield(); return "Hi " + name }

public func slowBig(_ n: Int) async -> Big { await Task.yield(); return Big(a: n, b: 2, c: 3, d: 4, e: 5) }
public func slowHalf(_ x: Double) async -> Double { await Task.yield(); return x / 2 }
public actor Bank { var total = 0; public init() {}; public func add(_ n: Int) async -> Int { total += n; return total } }
@MainActor public func onMain(_ n: Int) async -> Int { n * 3 }
public func lots(_ a: Int, _ b: Int, _ c: Int, _ d: Int, _ e: Int, _ f: Int, _ g: Int, _ h: Int, _ i: Int, _ j: Int, _ k: Int, _ l: Int, _ x: Double, _ s: String) -> Int { a+2*b+3*c+4*d+5*e+6*f+7*g+8*h+9*i+10*j+11*k+12*l + Int(x) + s.utf8.count }
public struct Oops: Error {}
public struct Big { public var a, b, c, d, e: Int }
