/**
 * Draws a page's block tree. Each block is looked up in the registry, its
 * "=path" props are filled from the data context, its onPress runs a named
 * action, and it sits in its own error boundary so one broken block never
 * takes the page down.
 */
import React, { createContext, useContext } from "react";
import { View } from "react-native";
import Text from "../../shared/i18n/Text";
import { getBlockDef } from "./registry.js";
import { resolveProps } from "./dataContext.js";
import { darkTheme as T, flip } from "../../shared/theme.js";
import { t } from "../../shared/i18n";

/** { data, runAction, app } — provided once by App.js. */
export const EngineContext = createContext(null);
export const useEngine = () => useContext(EngineContext);

class BlockErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.warn(`[engine] block "${this.props.blockId}" failed:`, error?.message || error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={{ padding: 12, margin: 8, borderRadius: 12, backgroundColor: T.cardBg }}>
        <Text style={flip({ color: T.textSecondary, textAlign: "right", fontSize: 13 })}>
          {t("הרכיב לא נטען (")}{this.props.blockType})
        </Text>
      </View>
    );
  }
}

export function BlockView({ block }) {
  const engine = useEngine();
  const def = block ? getBlockDef(block.type) : null;
  if (!def || !engine || block.hidden) return null;

  const props = resolveProps(block.props, engine.data);
  const children =
    def.container && Array.isArray(block.children)
      ? block.children.map((child, i) => <BlockView key={child.id || i} block={child} />)
      : null;
  const onPress = block.onPress ? () => engine.runAction(block.onPress) : undefined;
  const Component = def.component;

  return (
    <BlockErrorBoundary blockId={block.id} blockType={block.type}>
      <Component {...props} block={block} engine={engine} onPress={onPress}>
        {children}
      </Component>
    </BlockErrorBoundary>
  );
}

export function PageView({ page }) {
  if (!page?.root) return null;
  return <BlockView block={page.root} />;
}
