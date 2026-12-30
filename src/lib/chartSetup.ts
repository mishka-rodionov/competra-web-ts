import {
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  type ChartDataset,
} from 'chart.js'
import annotationPlugin from 'chartjs-plugin-annotation'
import zoomPlugin from 'chartjs-plugin-zoom'

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, zoomPlugin, annotationPlugin)

/** Сколько цветов в палитре линий (`--les-chart-series-1..12`), дальше по кругу. */
const SERIES_COLORS_COUNT = 12

/** Цвет линии участника — CSS-переменная; для canvas прочитать через `useChartColors`. */
export function raceGraphColor(index: number): string {
  return `var(--les-chart-series-${(index % SERIES_COLORS_COUNT) + 1})`
}

export type LineDataset = ChartDataset<'line', { x: number; y: number }[]>
