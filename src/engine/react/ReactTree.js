/**
 * Draws a React mini app's tree (built in the sandbox, see the "jsx"
 * language in scripts/langs/adapters.js) with real native components.
 *
 * Node: { id, type, props, events?: [propName], children?: [node | string] }.
 * A function prop arrives as a name in `events`; calling it sends
 * { type: "event", h: "<id>:<prop>", args } back to the sandbox.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Image,
  ScrollView,
  TextInput,
  Switch,
  Pressable,
  TouchableOpacity,
  Button,
  ActivityIndicator,
  Text as RNText,
} from "react-native";
import Text from "../../i18n/Text";

const NetContext = React.createContext(false);

// Only pictures already on the phone, or inside the code: no network.
// Pictures from the internet only for apps the user allowed it.
export const safeImageUri = (uri, allowNet = false) =>
  typeof uri === "string" &&
  (/^(data:image\/|file:|content:|ph:|assets-library:|blob:)/i.test(uri) || (allowNet && /^https:\/\//i.test(uri)))
    ? uri
    : null;

// What each event sends back: only plain values, never native event objects.
const EVENT_ARGS = {
  onChangeText: (text) => [String(text)],
  onValueChange: (v) => [v],
  onSubmitEditing: (e) => [{ text: e?.nativeEvent?.text ?? "" }],
  onEndEditing: (e) => [{ text: e?.nativeEvent?.text ?? "" }],
};
const argsOf = (name, args) => (EVENT_ARGS[name] ? EVENT_ARGS[name](...args) : []);

function eventProps(node, send) {
  const out = {};
  for (const name of node.events || []) {
    out[name] = (...args) => send({ type: "event", h: `${node.id}:${name}`, args: argsOf(name, args) });
  }
  return out;
}

// A text field keeps its own text while typing, so the round trip to the
// sandbox never moves the cursor; it takes the app's value when it changes.
function MiniTextInput({ node, send }) {
  const { value, ...rest } = node.props;
  const [text, setText] = useState(value ?? rest.defaultValue ?? "");
  const last = useRef(value);
  useEffect(() => {
    if (value !== undefined && value !== last.current) setText(String(value));
    last.current = value;
  }, [value]);
  const events = eventProps(node, send);
  return (
    <TextInput
      {...rest}
      {...events}
      value={String(text)}
      onChangeText={(v) => {
        setText(v);
        events.onChangeText?.(v);
      }}
    />
  );
}

function renderChildren(children, send, inText) {
  return (children || []).map((child, i) =>
    typeof child === "string" ? (
      inText ? (
        child
      ) : (
        // Plain text outside <Text> would crash React Native.
        <Text key={`t${i}`}>{child}</Text>
      )
    ) : (
      <MiniNode key={child.id} node={child} send={send} inText={inText} />
    ),
  );
}

export function MiniNode({ node, send, inText = false }) {
  const allowNet = React.useContext(NetContext);
  const { __text, ...props } = node.props || {};
  const events = eventProps(node, send);
  switch (node.type) {
    case "Text":
      return inText ? (
        <RNText {...props} {...events}>
          {node.children ? renderChildren(node.children, send, true) : __text}
        </RNText>
      ) : (
        <Text {...props} {...events}>
          {node.children ? renderChildren(node.children, send, true) : __text}
        </Text>
      );
    case "Image": {
      const uri = safeImageUri(props.source?.uri ?? props.src, allowNet);
      return uri ? <Image {...props} {...events} source={{ uri }} /> : <View style={props.style} />;
    }
    case "ScrollView":
      return (
        <ScrollView {...props} {...events}>
          {renderChildren(node.children, send)}
        </ScrollView>
      );
    case "TextInput":
      return <MiniTextInput node={node} send={send} />;
    case "Switch":
      return <Switch {...props} {...events} />;
    case "Pressable":
      return (
        <Pressable {...props} {...events}>
          {renderChildren(node.children, send)}
        </Pressable>
      );
    case "TouchableOpacity":
      return (
        <TouchableOpacity {...props} {...events}>
          {renderChildren(node.children, send)}
        </TouchableOpacity>
      );
    case "Button":
      return <Button title={String(props.title ?? "")} color={props.color} disabled={props.disabled} onPress={events.onPress || (() => {})} />;
    case "ActivityIndicator":
      return <ActivityIndicator {...props} />;
    default:
      // View, SafeAreaView, KeyboardAvoidingView.
      return (
        <View {...props} {...events}>
          {renderChildren(node.children, send)}
        </View>
      );
  }
}

export default function ReactTree({ tree, send, allowNet = false }) {
  return <NetContext.Provider value={allowNet}>{renderChildren(tree, send)}</NetContext.Provider>;
}
