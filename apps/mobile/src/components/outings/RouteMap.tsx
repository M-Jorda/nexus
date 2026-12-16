import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import type { RoutePoint } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-09-30 — "la carte des sorties": OpenStreetMap's tiles under the
// route(s), drawn once (no pan, no zoom): the zoom is the closest one that
// fits every point. Tiles drawn at half size, one zoom level up, stay sharp on
// a dense screen. OSM asks each app to name itself (User-Agent) and to show
// its attribution.
const TILE_DP = 128;
const MAX_ZOOM = 17;
const PADDING = 20;
const HEADERS = { 'User-Agent': 'NEXUS/1.0 (personal app; one user)' };

function project(point: RoutePoint, zoom: number): { x: number; y: number } {
  const size = TILE_DP * 2 ** zoom;
  const sin = Math.sin((point.lat * Math.PI) / 180);
  return {
    x: ((point.lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

export function RouteMap({ routes, height = 220 }: { routes: RoutePoint[][]; height?: number }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const points = routes.flat();
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  const north = Math.max(...lats);
  const south = Math.min(...lats);
  const west = Math.min(...lngs);
  const east = Math.max(...lngs);

  let zoom = MAX_ZOOM;
  if (width > 0) {
    for (; zoom > 1; zoom -= 1) {
      const topLeft = project({ lat: north, lng: west }, zoom);
      const bottomRight = project({ lat: south, lng: east }, zoom);
      if (bottomRight.x - topLeft.x <= width - 2 * PADDING && bottomRight.y - topLeft.y <= height - 2 * PADDING) break;
    }
  }
  const topLeft = project({ lat: north, lng: west }, zoom);
  const bottomRight = project({ lat: south, lng: east }, zoom);
  const left = (topLeft.x + bottomRight.x) / 2 - width / 2;
  const top = (topLeft.y + bottomRight.y) / 2 - height / 2;
  const count = 2 ** zoom;
  const tiles: Array<{ key: string; uri: string; x: number; y: number }> = [];
  if (width > 0 && points.length > 0) {
    for (let tx = Math.floor(left / TILE_DP); tx <= Math.floor((left + width) / TILE_DP); tx += 1) {
      for (let ty = Math.floor(top / TILE_DP); ty <= Math.floor((top + height) / TILE_DP); ty += 1) {
        if (ty < 0 || ty >= count) continue;
        const wrapped = ((tx % count) + count) % count;
        tiles.push({
          key: `${zoom}-${tx}-${ty}`,
          uri: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`,
          x: tx * TILE_DP - left,
          y: ty * TILE_DP - top,
        });
      }
    }
  }
  const line = (route: RoutePoint[]) =>
    route
      .map((point) => {
        const p = project(point, zoom);
        return `${(p.x - left).toFixed(1)},${(p.y - top).toFixed(1)}`;
      })
      .join(' ');
  const at = (point: RoutePoint) => {
    const p = project(point, zoom);
    return { cx: p.x - left, cy: p.y - top };
  };

  return (
    <View
      style={[
        styles.map,
        { height, backgroundColor: theme.colors.surfaceOverlay, borderColor: theme.colors.borderHairline },
      ]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="image"
      accessibilityLabel={routes.length > 1 ? L().sport.bits.routes(routes.length) : L().sport.bits.route}
    >
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.uri, headers: HEADERS }}
          style={[styles.tile, { left: tile.x, top: tile.y }]}
        />
      ))}
      {width > 0 && points.length > 0 ? (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          {routes.map((route, index) => (
            <Polyline
              key={index}
              points={line(route)}
              fill="none"
              stroke={theme.colors.accent}
              strokeWidth={routes.length > 1 ? 3 : 4}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={routes.length > 1 ? 0.8 : 1}
            />
          ))}
          {routes.length === 1 && routes[0]!.length > 1 ? (
            <>
              <Circle {...at(routes[0]![0]!)} r={6} fill={theme.colors.success} stroke="#fff" strokeWidth={2} />
              <Circle
                {...at(routes[0]![routes[0]!.length - 1]!)}
                r={6}
                fill={theme.colors.danger}
                stroke="#fff"
                strokeWidth={2}
              />
            </>
          ) : null}
        </Svg>
      ) : null}
      <Text style={styles.attribution}>© OpenStreetMap</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', overflow: 'hidden', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  tile: { position: 'absolute', width: TILE_DP, height: TILE_DP },
  attribution: {
    position: 'absolute',
    right: 4,
    bottom: 2,
    fontSize: 9,
    color: '#333',
    backgroundColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: 3,
  },
});
