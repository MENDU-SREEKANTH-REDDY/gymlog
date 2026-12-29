import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useApp } from '../context/AppContext';
import { TYPOGRAPHY } from '../theme/tokens';

export function SvgLineChart({
  labels,
  values,
  unitSuffix = '',
  height = 190,
  emptyMessage = 'Log at least 2 sessions to view a progression chart.',
}: {
  labels: string[];
  values: number[];
  unitSuffix?: string;
  height?: number;
  emptyMessage?: string;
}) {
  const { colors } = useApp();
  const [width, setWidth] = React.useState(300);

  if (values.length < 2) {
    return (
      <View
        style={[
          styles.empty,
          { height: Math.min(height, 140), borderColor: colors.border },
        ]}
      >
        <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted, textAlign: 'center' }]}>
          {emptyMessage}
        </Text>
      </View>
    );
  }

  const padTop = 18;
  const padBottom = 26;
  const padLeft = 44;
  const padRight = 14;
  const chartW = Math.max(80, width - padLeft - padRight);
  const chartH = Math.max(60, height - padTop - padBottom);

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal;
  const yMin = range === 0 ? Math.max(0, minVal - 5) : Math.max(0, minVal - range * 0.15);
  const yMax = range === 0 ? minVal + 5 : maxVal + range * 0.15;
  const ySpan = Math.max(1, yMax - yMin);

  const points = values.map((v, idx) => {
    const x = padLeft + (idx / Math.max(1, values.length - 1)) * chartW;
    const y = padTop + chartH - ((v - yMin) / ySpan) * chartH;
    return { x, y, v, label: labels[idx] ?? '' };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} ` +
    `L ${points[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`;

  const gridLevels = [0, 0.5, 1];
  const xLabelIndices =
    points.length <= 4
      ? points.map((_, i) => i)
      : [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width || 300)} style={{ width: '100%' }}>
      <Svg width={width} height={height}>
        {gridLevels.map((lvl) => {
          const y = padTop + chartH * (1 - lvl);
          const val = yMin + ySpan * lvl;
          const formatted = val >= 100 ? String(Math.round(val)) : val.toFixed(val % 1 === 0 ? 0 : 1);
          return (
            <React.Fragment key={lvl}>
              <Line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={colors.border}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <SvgText
                x={padLeft - 8}
                y={y + 4}
                fill={colors.textMuted}
                fontSize={10}
                textAnchor="end"
              >
                {formatted}
              </SvgText>
            </React.Fragment>
          );
        })}

        <Path
          d={areaPath}
          fill={colors.mode === 'dark' ? 'rgba(245,245,247,0.06)' : 'rgba(17,17,20,0.06)'}
        />
        <Path
          d={linePath}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((p, idx) => (
          <Circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={idx === points.length - 1 ? 4.5 : 3}
            fill={idx === points.length - 1 ? colors.positive : colors.primary}
          />
        ))}

        {xLabelIndices.map((idx) => (
          <SvgText
            key={idx}
            x={points[idx].x}
            y={height - 6}
            fill={colors.textMuted}
            fontSize={10}
            textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
          >
            {points[idx].label}
          </SvgText>
        ))}
      </Svg>
      <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted, textAlign: 'right', marginTop: 2 }]}>
        Latest: {values[values.length - 1]}
        {unitSuffix}
      </Text>
    </View>
  );
}

export function SvgBarChart({
  labels,
  values,
  height = 160,
  emptyMessage = 'No workout data recorded for this period yet.',
}: {
  labels: string[];
  values: number[];
  height?: number;
  emptyMessage?: string;
}) {
  const { colors } = useApp();
  const [width, setWidth] = React.useState(300);

  const hasAny = values.some((v) => v > 0);
  if (values.length === 0 || !hasAny) {
    return (
      <View
        style={[
          styles.empty,
          { height: Math.min(height, 120), borderColor: colors.border },
        ]}
      >
        <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted, textAlign: 'center' }]}>
          {emptyMessage}
        </Text>
      </View>
    );
  }

  const padTop = 18;
  const padBottom = 26;
  const padLeft = 10;
  const padRight = 10;
  const chartW = Math.max(80, width - padLeft - padRight);
  const chartH = Math.max(50, height - padTop - padBottom);
  const maxVal = Math.max(1, ...values);
  const slotW = chartW / values.length;
  const barW = Math.min(28, slotW * 0.58);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width || 300)} style={{ width: '100%' }}>
      <Svg width={width} height={height}>
        {values.map((v, idx) => {
          const barH = Math.max(v > 0 ? 4 : 1, (v / maxVal) * chartH);
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const y = padTop + chartH - barH;
          return (
            <React.Fragment key={idx}>
              <Rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={4}
                fill={v > 0 ? colors.primary : colors.border}
              />
              {v > 0 ? (
                <SvgText
                  x={x + barW / 2}
                  y={y - 5}
                  fill={colors.textSecondary}
                  fontSize={10}
                  textAnchor="middle"
                >
                  {v}
                </SvgText>
              ) : null}
              <SvgText
                x={x + barW / 2}
                y={height - 6}
                fill={colors.textMuted}
                fontSize={10}
                textAnchor="middle"
              >
                {labels[idx] ?? ''}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
});
