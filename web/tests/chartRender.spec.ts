import { describe, expect, it } from 'vitest'
import * as echarts from 'echarts/core'
import {
  LineChart, BarChart, PieChart, ScatterChart, GaugeChart, RadarChart, FunnelChart, MapChart
} from 'echarts/charts'
import {
  GridComponent, TooltipComponent, LegendComponent, TitleComponent,
  DatasetComponent, RadarComponent, GeoComponent, VisualMapComponent
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { buildOption } from '@/config/charts'
import { chartDemos } from '@/config/charts/demos'

echarts.use([LineChart, BarChart, PieChart, ScatterChart, GaugeChart, RadarChart, FunnelChart, MapChart,
  GridComponent, TooltipComponent, LegendComponent, TitleComponent, DatasetComponent,
  RadarComponent, GeoComponent, VisualMapComponent, SVGRenderer])

describe('echarts SSR smoke', () => {
  for (const d of chartDemos) {
    it('renders ' + d.config.type, () => {
      const chart = echarts.init(null as any, null, { renderer: 'svg', ssr: true, width: 800, height: 480 })
      chart.setOption(buildOption(d.config.type, d.config))
      const svg = (chart as any).renderToSVGString()
      expect(svg).toContain('<svg')
      expect(svg.length).toBeGreaterThan(500)
      chart.dispose()
    })
  }
})
