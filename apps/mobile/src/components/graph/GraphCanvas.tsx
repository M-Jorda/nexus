import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import type { GraphEdge, GraphNode } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';

interface SimNode extends GraphNode, SimulationNodeDatum {}
interface SimLink extends SimulationLinkDatum<SimNode> {
  score: number;
}

// Mel, 2026-10-05 — a node's genre: its notes gather around one point per
// genre (on a circle) and take its colour.
export interface NodeGroup {
  key: string;
  color: string;
}

const GROUP_PULL = 0.12;

function layout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  width: number,
  height: number,
  groupOf?: (node: GraphNode) => NodeGroup | null,
): SimNode[] {
  const simNodes: SimNode[] = nodes.map((n) => ({ ...n }));
  const nodeById = new Map(simNodes.map((n) => [n.id, n]));
  const simLinks: SimLink[] = edges
    .filter((e) => nodeById.has(e.source) && nodeById.has(e.target))
    .map((e) => ({ source: e.source, target: e.target, score: e.score }));

  const simulation = forceSimulation(simNodes)
    .force(
      'link',
      forceLink<SimNode, SimLink>(simLinks)
        .id((d) => d.id)
        .distance(50)
        .strength(0.3),
    )
    .force('charge', forceManyBody().strength(-60))
    .force('center', forceCenter(width / 2, height / 2))
    .force('collide', forceCollide(20))
    .stop();

  if (groupOf) {
    const keys = [...new Set(simNodes.map((node) => groupOf(node)?.key).filter((key): key is string => !!key))];
    const radius = Math.min(width, height) * 0.32;
    const anchor = new Map(
      keys.map((key, index) => {
        const angle = (2 * Math.PI * index) / Math.max(1, keys.length);
        return [key, { x: width / 2 + radius * Math.cos(angle), y: height / 2 + radius * Math.sin(angle) }];
      }),
    );
    const target = (node: SimNode) => anchor.get(groupOf(node)?.key ?? '');
    const pull = (node: SimNode) => (target(node) ? GROUP_PULL : 0);
    simulation
      .force('groupX', forceX<SimNode>((node) => target(node)?.x ?? width / 2).strength(pull))
      .force('groupY', forceY<SimNode>((node) => target(node)?.y ?? height / 2).strength(pull));
  }

  // Up to 500 nodes (Story 9.3's cap) settles well within a frame budget
  // ticked synchronously — same reasoning as the web GraphCanvas.
  for (let i = 0; i < 300; i += 1) {
    simulation.tick();
  }

  return simNodes;
}

export function GraphCanvas({
  nodes,
  edges,
  typeFilter,
  onNodePress,
  interactive = true,
  groupOf,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  typeFilter: 'all' | 'note' | 'dream';
  onNodePress?: (node: GraphNode) => void;
  interactive?: boolean;
  groupOf?: (node: GraphNode) => NodeGroup | null;
}) {
  const theme = useTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  // Mirrors `transform` for the PanResponder callbacks below, which close
  // over state from the single render that created them (`useRef` never
  // recreates the responder) — reading `transformRef.current` instead of
  // `transform` keeps every gesture calculation anchored to the latest
  // committed value instead of whatever it was on mount.
  const transformRef = useRef(transform);
  transformRef.current = transform;

  // Baseline reset whenever the touch count itself changes (not only on
  // gesture start) — `gestureState.dx/dy` accumulates from the original
  // `onPanResponderGrant`, so without this a 1→2→1 finger transition mid-
  // gesture reused a stale baseline and made the canvas jump.
  const gesture = useRef({ touchCount: 0, anchorX: 0, anchorY: 0, originX: 0, originY: 0, pinchDistance: 0, originScale: 1 });

  function resetGestureBaseline(touches: readonly { pageX: number; pageY: number }[]): void {
    const t = transformRef.current;
    gesture.current = {
      touchCount: touches.length,
      anchorX: touches[0]?.pageX ?? 0,
      anchorY: touches[0]?.pageY ?? 0,
      originX: t.x,
      originY: t.y,
      pinchDistance: touches.length === 2 ? Math.hypot(touches[0]!.pageX - touches[1]!.pageX, touches[0]!.pageY - touches[1]!.pageY) : 0,
      originScale: t.scale,
    };
  }

  const simNodes = useMemo(
    () => (size.width > 0 && size.height > 0 ? layout(nodes, edges, size.width, size.height, groupOf) : []),
    [nodes, edges, size.width, size.height, groupOf],
  );
  const nodeById = useMemo(() => new Map(simNodes.map((n) => [n.id, n])), [simNodes]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => resetGestureBaseline(event.nativeEvent.touches),
      onPanResponderMove: (event) => {
        const touches = event.nativeEvent.touches;
        if (touches.length !== gesture.current.touchCount) {
          resetGestureBaseline(touches);
          return;
        }
        if (touches.length === 2) {
          const [a, b] = touches;
          const distance = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
          const nextScale = Math.min(4, Math.max(0.3, gesture.current.originScale * (distance / gesture.current.pinchDistance)));
          setTransform((prev) => ({ ...prev, scale: nextScale }));
          return;
        }
        const touch = touches[0];
        if (!touch) {
          return;
        }
        setTransform({
          x: gesture.current.originX + (touch.pageX - gesture.current.anchorX),
          y: gesture.current.originY + (touch.pageY - gesture.current.anchorY),
          scale: gesture.current.originScale,
        });
      },
    }),
  ).current;

  function opacityFor(node: SimNode): number {
    return typeFilter === 'all' || node.type === typeFilter ? 1 : 0.2;
  }

  function isFilteredOut(node: SimNode): boolean {
    return typeFilter !== 'all' && node.type !== typeFilter;
  }

  return (
    <View
      style={styles.container}
      {...(interactive ? panResponder.panHandlers : {})}
      onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
    >
      {size.width > 0 && (
        <Svg width={size.width} height={size.height}>
          <G x={transform.x} y={transform.y} scale={transform.scale}>
            {edges
              .filter((e) => nodeById.has(e.source) && nodeById.has(e.target))
              .map((edge) => {
                const source = nodeById.get(edge.source)!;
                const target = nodeById.get(edge.target)!;
                return (
                  <Line
                    key={`${edge.source}-${edge.target}`}
                    x1={source.x ?? 0}
                    y1={source.y ?? 0}
                    x2={target.x ?? 0}
                    y2={target.y ?? 0}
                    stroke={theme.colors.borderHairline}
                    strokeWidth={1 + edge.score}
                    opacity={0.6}
                  />
                );
              })}
            {simNodes.map((node) => (
              <G key={node.id} opacity={opacityFor(node)}>
                <Circle
                  cx={node.x ?? 0}
                  cy={node.y ?? 0}
                  r={interactive ? 9 : 5}
                  // Node type is a data category: series 1 (notes) and 4 (dreams), DL-V2-27.
                  // Mel, 2026-10-05: a note's genre colour when it has one.
                  fill={groupOf?.(node)?.color ?? (node.type === 'note' ? theme.colors.series1 : theme.colors.series4)}
                  onPress={interactive && !isFilteredOut(node) ? () => onNodePress?.(node) : undefined}
                />
                {interactive && (
                  <SvgText x={(node.x ?? 0) + 12} y={(node.y ?? 0) + 4} fontSize={11} fill={theme.colors.inkSecondary}>
                    {node.label.length > 24 ? `${node.label.slice(0, 24)}…` : node.label}
                  </SvgText>
                )}
              </G>
            ))}
          </G>
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
});
