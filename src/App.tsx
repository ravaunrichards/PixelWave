import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import './styles.css'

type Tool = 'move' | 'brush' | 'eraser' | 'eyedropper' | 'line' | 'rectangle' | 'ellipse' | 'text'
type Layer = { id: string; name: string; canvas: HTMLCanvasElement; visible: boolean; opacity: number; blendMode: GlobalCompositeOperation }
type Point = { x: number; y: number }
type Adjustments = { brightness: number; contrast: number; saturation: number; hue: number; warmth: number; grayscale: number }
type ExportFormat = 'image/png' | 'image/jpeg' | 'image/webp'
type BrushPreset = 'Hard Round' | 'Soft Airbrush' | 'Ink Pen' | 'Pencil' | 'Dry Media'

const LOOK_PRESETS: { name: string; values: Adjustments }[] = [
  { name: 'PixelWave Original', values: { brightness: 100, contrast: 100, saturation: 100, hue: 0, warmth: 0, grayscale: 0 } },
  { name: 'Golden Hour', values: { brightness: 104, contrast: 106, saturation: 112, hue: -7, warmth: 24, grayscale: 0 } },
  { name: 'Cool Film', values: { brightness: 101, contrast: 110, saturation: 92, hue: 13, warmth: 0, grayscale: 0 } },
  { name: 'Vivid Pop', values: { brightness: 103, contrast: 116, saturation: 142, hue: 0, warmth: 0, grayscale: 0 } },
  { name: 'Soft Portrait', values: { brightness: 108, contrast: 94, saturation: 86, hue: -4, warmth: 12, grayscale: 0 } },
  { name: 'Noir', values: { brightness: 102, contrast: 118, saturation: 0, hue: 0, warmth: 0, grayscale: 100 } },
]

const BLEND_MODES: { value: GlobalCompositeOperation; label: string }[] = [
  { value: 'source-over', label: 'Normal' }, { value: 'multiply', label: 'Multiply' }, { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' }, { value: 'darken', label: 'Darken' }, { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color dodge' }, { value: 'color-burn', label: 'Color burn' }, { value: 'hard-light', label: 'Hard light' },
  { value: 'soft-light', label: 'Soft light' }, { value: 'difference', label: 'Difference' }, { value: 'exclusion', label: 'Exclusion' },
  { value: 'hue', label: 'Hue' }, { value: 'saturation', label: 'Saturation' }, { value: 'color', label: 'Color' }, { value: 'luminosity', label: 'Luminosity' },
]

const configureBrush = (context: CanvasRenderingContext2D, preset: BrushPreset, size: number, color: string) => {
  context.strokeStyle = color
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.shadowColor = color
  context.shadowBlur = 0
  context.globalAlpha = 1
  context.setLineDash([])
  if (preset === 'Soft Airbrush') {
    context.lineWidth = size
    context.globalAlpha = 0.18
    context.shadowBlur = size * 0.55
  } else if (preset === 'Ink Pen') {
    context.lineWidth = Math.max(1, size * 0.45)
  } else if (preset === 'Pencil') {
    context.lineWidth = Math.max(1, size * 0.32)
    context.globalAlpha = 0.78
  } else if (preset === 'Dry Media') {
    context.lineWidth = Math.max(1, size * 0.85)
    context.globalAlpha = 0.64
    context.setLineDash([Math.max(1, size * 0.12), Math.max(1, size * 0.1)])
  } else {
    context.lineWidth = size
  }
}

const toolItems: { id: Tool; label: string; glyph: string }[] = [
  { id: 'move', label: 'Move', glyph: '↖' },
  { id: 'brush', label: 'Brush', glyph: '✎' },
  { id: 'eraser', label: 'Eraser', glyph: '◩' },
  { id: 'eyedropper', label: 'Eyedropper', glyph: '◉' },
  { id: 'line', label: 'Line', glyph: '╱' },
  { id: 'rectangle', label: 'Rectangle', glyph: '□' },
  { id: 'ellipse', label: 'Ellipse', glyph: '◯' },
  { id: 'text', label: 'Text', glyph: 'T' },
]

const makeId = () => globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2)
const createLayerCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

type PixelWaveProps = { embedded?: boolean; onClose?: () => void; profile?: { displayName?: string; username?: string; avatarUrl?: string | null } }

export default function App({ embedded = false, onClose, profile }: PixelWaveProps = {}) {
  const stageRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const projectFileRef = useRef<HTMLInputElement>(null)
  const layersRef = useRef<Layer[]>([])
  const activeLayerRef = useRef('')
  const drawingRef = useRef(false)
  const startRef = useRef<Point | null>(null)
  const lastRef = useRef<Point | null>(null)
  const previewRef = useRef<{ tool: Tool; from: Point; to: Point } | null>(null)
  const undoRef = useRef<Record<string, ImageData[]>>({})
  const redoRef = useRef<Record<string, ImageData[]>>({})
  const [layers, setLayers] = useState<Layer[]>([])
  const [activeLayerId, setActiveLayerId] = useState('')
  const [tool, setTool] = useState<Tool>('brush')
  const [documentSize, setDocumentSize] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(100)
  const [brushSize, setBrushSize] = useState(24)
  const [brushPreset, setBrushPreset] = useState<BrushPreset>('Hard Round')
  const [brushColor, setBrushColor] = useState('#f5f7ff')
  const [textValue, setTextValue] = useState('PixelWave')
  const [textSize, setTextSize] = useState(72)
  const [adjustments, setAdjustments] = useState<Adjustments>({ brightness: 100, contrast: 100, saturation: 100, hue: 0, warmth: 0, grayscale: 0 })
  const [renderTick, setRenderTick] = useState(0)
  const [notice, setNotice] = useState('Open an image to begin creating.')
  const [documentName, setDocumentName] = useState('Untitled canvas')
  const [exportFormat, setExportFormat] = useState<ExportFormat>('image/png')
  const [newCanvasWidth, setNewCanvasWidth] = useState(1920)
  const [newCanvasHeight, setNewCanvasHeight] = useState(1080)

  useEffect(() => { layersRef.current = layers }, [layers])
  useEffect(() => { activeLayerRef.current = activeLayerId }, [activeLayerId])

  const activeLayer = useMemo(() => layers.find((layer) => layer.id === activeLayerId) ?? null, [layers, activeLayerId])

  const renderStage = useCallback(() => {
    const stage = stageRef.current
    if (!stage || !documentSize.width || !documentSize.height) return
    const context = stage.getContext('2d')
    if (!context) return
    if (stage.width !== documentSize.width || stage.height !== documentSize.height) {
      stage.width = documentSize.width
      stage.height = documentSize.height
    }
    context.clearRect(0, 0, stage.width, stage.height)
    context.save()
    context.filter = `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturation}%) hue-rotate(${adjustments.hue}deg) sepia(${adjustments.warmth}%) grayscale(${adjustments.grayscale}%)`
    for (const layer of layersRef.current) {
      if (!layer.visible) continue
      context.globalAlpha = layer.opacity / 100
      context.globalCompositeOperation = layer.blendMode
      context.drawImage(layer.canvas, 0, 0)
    }
    context.restore()
    const preview = previewRef.current
    if (preview) {
      context.save()
      context.strokeStyle = brushColor
      context.fillStyle = brushColor
      context.lineWidth = brushSize
      context.lineCap = 'round'
      context.lineJoin = 'round'
      const width = preview.to.x - preview.from.x
      const height = preview.to.y - preview.from.y
      if (preview.tool === 'line') {
        context.beginPath()
        context.moveTo(preview.from.x, preview.from.y)
        context.lineTo(preview.to.x, preview.to.y)
        context.stroke()
      } else if (preview.tool === 'rectangle') {
        context.strokeRect(preview.from.x, preview.from.y, width, height)
      } else if (preview.tool === 'ellipse') {
        context.beginPath()
        context.ellipse(preview.from.x + width / 2, preview.from.y + height / 2, Math.abs(width / 2), Math.abs(height / 2), 0, 0, Math.PI * 2)
        context.stroke()
      }
      context.restore()
    }
  }, [adjustments, brushColor, brushSize, documentSize])

  useEffect(() => { renderStage() }, [renderStage, layers, renderTick])

  const createBlankDocument = () => {
    const width = Math.round(newCanvasWidth)
    const height = Math.round(newCanvasHeight)
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 16000 || height > 16000 || width * height > 50_000_000) {
      return setNotice('Canvas dimensions must be positive, at most 16,000 px per side and no more than 50 megapixels.')
    }
    const canvas = createLayerCanvas(width, height)
    const layer: Layer = { id: makeId(), name: 'Background', canvas, visible: true, opacity: 100, blendMode: 'source-over' }
    layersRef.current = [layer]
    setLayers([layer])
    setActiveLayerId(layer.id)
    setDocumentSize({ width, height })
    setDocumentName('Untitled canvas')
    setZoom(Math.min(100, Math.round(900 / Math.max(width, height) * 100)) || 100)
    undoRef.current = {}
    redoRef.current = {}
    setNotice(`Created a blank ${width} × ${height} canvas.`)
  }

  const openImage = async (file: File) => {
    if (file.size > 250 * 1024 * 1024) return setNotice('Image exceeds the 250 MB safety limit.')
    if (!file.type.startsWith('image/')) {
      setNotice('Choose a supported image file.')
      return
    }
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      if (image.naturalWidth * image.naturalHeight > 50_000_000) throw new Error('Image exceeds the 50-megapixel browser editing limit.')
      const canvas = createLayerCanvas(image.naturalWidth, image.naturalHeight)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas rendering is unavailable in this browser.')
      context.drawImage(image, 0, 0)
      const firstLayer: Layer = { id: makeId(), name: 'Background', canvas, visible: true, opacity: 100, blendMode: 'source-over' }
      layersRef.current = [firstLayer]
      setLayers([firstLayer])
      setActiveLayerId(firstLayer.id)
      setDocumentSize({ width: image.naturalWidth, height: image.naturalHeight })
      setDocumentName(file.name.replace(/\.[^.]+$/, '') || 'Untitled canvas')
      setZoom(Math.min(100, Math.round(900 / Math.max(image.naturalWidth, image.naturalHeight) * 100)) || 100)
      undoRef.current = {}
      redoRef.current = {}
      setNotice(`Opened ${file.name} · ${image.naturalWidth} × ${image.naturalHeight}`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open this image.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void openImage(file)
    event.target.value = ''
  }

  const addLayer = () => {
    if (!documentSize.width) return setNotice('Open an image before adding a layer.')
    const layer: Layer = { id: makeId(), name: `Layer ${layers.length}`, canvas: createLayerCanvas(documentSize.width, documentSize.height), visible: true, opacity: 100, blendMode: 'source-over' }
    setLayers((current) => [...current, layer])
    setActiveLayerId(layer.id)
    setNotice('Transparent layer added.')
  }

  const updateLayer = (id: string, update: Partial<Pick<Layer, 'visible' | 'opacity' | 'name' | 'blendMode'>>) => {
    setLayers((current) => current.map((layer) => layer.id === id ? { ...layer, ...update } : layer))
  }

  const moveLayer = (id: string, offset: -1 | 1) => {
    const current = layersRef.current
    const index = current.findIndex((layer) => layer.id === id)
    const target = index + offset
    if (index < 0 || target < 0 || target >= current.length) return
    const next = [...current]
    ;[next[index], next[target]] = [next[target], next[index]]
    layersRef.current = next
    setLayers(next)
  }

  const deleteLayer = (id: string) => {
    if (layers.length <= 1) return setNotice('A document must keep at least one layer.')
    const next = layers.filter((layer) => layer.id !== id)
    setLayers(next)
    if (activeLayerId === id) setActiveLayerId(next[next.length - 1].id)
    delete undoRef.current[id]
    delete redoRef.current[id]
  }

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = stageRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(documentSize.width, (event.clientX - rect.left) * canvas.width / rect.width)),
      y: Math.max(0, Math.min(documentSize.height, (event.clientY - rect.top) * canvas.height / rect.height)),
    }
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!documentSize.width || tool === 'move') return
    const layer = layersRef.current.find((item) => item.id === activeLayerRef.current)
    if (!layer) return setNotice('Select a layer before editing.')
    const point = pointFromEvent(event)
    if (tool === 'eyedropper') {
      const stageContext = stageRef.current?.getContext('2d')
      if (!stageContext) return
      const pixel = stageContext.getImageData(Math.min(documentSize.width - 1, Math.floor(point.x)), Math.min(documentSize.height - 1, Math.floor(point.y)), 1, 1).data
      if (pixel[3] > 0) {
        const hex = `#${[pixel[0], pixel[1], pixel[2]].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
        setBrushColor(hex)
        setNotice(`Sampled ${hex.toUpperCase()} from the canvas.`)
      }
      return
    }
    const context = layer.canvas.getContext('2d')
    if (!context) return
    const snapshot = context.getImageData(0, 0, layer.canvas.width, layer.canvas.height)
    undoRef.current[layer.id] = [...(undoRef.current[layer.id] ?? []), snapshot].slice(-30)
    redoRef.current[layer.id] = []
    drawingRef.current = true
    startRef.current = point
    lastRef.current = point
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'text') {
      context.save()
      context.fillStyle = brushColor
      context.font = `600 ${textSize}px Inter, system-ui, sans-serif`
      context.textBaseline = 'top'
      context.fillText(textValue || 'Text', point.x, point.y)
      context.restore()
      drawingRef.current = false
      setRenderTick((value) => value + 1)
    } else if (tool === 'brush' || tool === 'eraser') {
      context.save()
      context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
      if (tool === 'brush') configureBrush(context, brushPreset, brushSize, brushColor)
      else {
        context.strokeStyle = brushColor
        context.lineWidth = brushSize
        context.lineCap = 'round'
        context.lineJoin = 'round'
      }
      context.beginPath()
      context.moveTo(point.x, point.y)
      context.lineTo(point.x + 0.01, point.y + 0.01)
      context.stroke()
      context.restore()
      setRenderTick((value) => value + 1)
    } else {
      previewRef.current = { tool, from: point, to: point }
      setRenderTick((value) => value + 1)
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !startRef.current) return
    const point = pointFromEvent(event)
    const layer = layersRef.current.find((item) => item.id === activeLayerRef.current)
    if (!layer) return
    if (tool === 'brush' || tool === 'eraser') {
      const context = layer.canvas.getContext('2d')
      if (!context) return
      context.save()
      context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
      if (tool === 'brush') configureBrush(context, brushPreset, brushSize, brushColor)
      else {
        context.strokeStyle = brushColor
        context.lineWidth = brushSize
        context.lineCap = 'round'
        context.lineJoin = 'round'
      }
      context.beginPath()
      context.moveTo(lastRef.current?.x ?? point.x, lastRef.current?.y ?? point.y)
      context.lineTo(point.x, point.y)
      context.stroke()
      context.restore()
      lastRef.current = point
    } else if (previewRef.current) {
      previewRef.current = { ...previewRef.current, to: point }
    }
    setRenderTick((value) => value + 1)
  }

  const onPointerUp = () => {
    if (!drawingRef.current) return
    const layer = layersRef.current.find((item) => item.id === activeLayerRef.current)
    const preview = previewRef.current
    if (layer && preview) {
      const context = layer.canvas.getContext('2d')
      if (context) {
        context.save()
        context.strokeStyle = brushColor
        context.lineWidth = brushSize
        context.lineCap = 'round'
        context.lineJoin = 'round'
        const width = preview.to.x - preview.from.x
        const height = preview.to.y - preview.from.y
        if (preview.tool === 'line') {
          context.beginPath()
          context.moveTo(preview.from.x, preview.from.y)
          context.lineTo(preview.to.x, preview.to.y)
          context.stroke()
        } else if (preview.tool === 'rectangle') context.strokeRect(preview.from.x, preview.from.y, width, height)
        else if (preview.tool === 'ellipse') {
          context.beginPath()
          context.ellipse(preview.from.x + width / 2, preview.from.y + height / 2, Math.abs(width / 2), Math.abs(height / 2), 0, 0, Math.PI * 2)
          context.stroke()
        }
        context.restore()
      }
    }
    drawingRef.current = false
    startRef.current = null
    lastRef.current = null
    previewRef.current = null
    setLayers((current) => [...current])
    setRenderTick((value) => value + 1)
  }

  const undo = () => {
    const layer = layersRef.current.find((item) => item.id === activeLayerRef.current)
    if (!layer) return
    const previous = undoRef.current[layer.id]?.pop()
    if (!previous) return setNotice('Nothing more to undo on this layer.')
    const context = layer.canvas.getContext('2d')
    if (!context) return
    const current = context.getImageData(0, 0, layer.canvas.width, layer.canvas.height)
    redoRef.current[layer.id] = [...(redoRef.current[layer.id] ?? []), current]
    context.putImageData(previous, 0, 0)
    setLayers((items) => [...items])
  }

  const redo = () => {
    const layer = layersRef.current.find((item) => item.id === activeLayerRef.current)
    if (!layer) return
    const next = redoRef.current[layer.id]?.pop()
    if (!next) return setNotice('Nothing more to redo on this layer.')
    const context = layer.canvas.getContext('2d')
    if (!context) return
    const current = context.getImageData(0, 0, layer.canvas.width, layer.canvas.height)
    undoRef.current[layer.id] = [...(undoRef.current[layer.id] ?? []), current]
    context.putImageData(next, 0, 0)
    setLayers((items) => [...items])
  }

  const saveProject = () => {
    if (!documentSize.width) return setNotice('Open an image before saving a project.')
    try {
      const project = {
        format: 'pixelwave-project',
        version: 1,
        name: documentName,
        width: documentSize.width,
        height: documentSize.height,
        adjustments,
        layers: layersRef.current.map((layer) => ({
          id: layer.id,
          name: layer.name,
          visible: layer.visible,
          opacity: layer.opacity,
          blendMode: layer.blendMode,
          image: layer.canvas.toDataURL('image/png'),
        })),
      }
      const blob = new Blob([JSON.stringify(project)], { type: 'application/vnd.pixelwave.project+json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${documentName || 'pixelwave-project'}.pxw`
      anchor.click()
      URL.revokeObjectURL(url)
      setNotice('Layered PixelWave project saved.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Project save failed.')
    }
  }

  const openProject = async (file: File) => {
    if (file.size > 250 * 1024 * 1024) return setNotice('Project file exceeds the 250 MB safety limit.')
    try {
      const project = JSON.parse(await file.text()) as {
        format?: unknown; version?: unknown; name?: unknown; width?: unknown; height?: unknown;
        adjustments?: Partial<Adjustments>; layers?: Array<{
          id?: unknown; name?: unknown; visible?: unknown; opacity?: unknown; blendMode?: unknown; image?: unknown
        }>
      }
      if (project.format !== 'pixelwave-project' || project.version !== 1 || !Array.isArray(project.layers) || !project.layers.length || project.layers.length > 100) {
        throw new Error('This is not a supported PixelWave project file.')
      }
      const width = Number(project.width)
      const height = Number(project.height)
      if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 30000 || height > 30000 || width * height > 50_000_000) {
        throw new Error('The project canvas dimensions are invalid.')
      }
      const restored: Layer[] = []
      for (const item of project.layers) {
        if (typeof item.image !== 'string' || !item.image.startsWith('data:image/')) throw new Error('A project layer contains an invalid embedded image.')
        const image = new Image()
        image.src = item.image
        await image.decode()
        if (image.naturalWidth * image.naturalHeight > 50_000_000) throw new Error('A project layer exceeds the 50-megapixel safety limit.')
        const canvas = createLayerCanvas(width, height)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas rendering is unavailable.')
        context.drawImage(image, 0, 0, width, height)
        const requestedMode = item.blendMode
        const blendMode = BLEND_MODES.some((mode) => mode.value === requestedMode)
          ? requestedMode as GlobalCompositeOperation : 'source-over'
        restored.push({
          id: typeof item.id === 'string' ? item.id : makeId(),
          name: typeof item.name === 'string' ? item.name.slice(0, 80) : `Layer ${restored.length + 1}`,
          canvas,
          visible: typeof item.visible === 'boolean' ? item.visible : true,
          opacity: typeof item.opacity === 'number' && Number.isFinite(item.opacity) ? Math.max(0, Math.min(100, item.opacity)) : 100,
          blendMode,
        })
      }
      layersRef.current = restored
      setLayers(restored)
      setActiveLayerId(restored[restored.length - 1].id)
      setDocumentSize({ width, height })
      setDocumentName(typeof project.name === 'string' ? project.name.slice(0, 120) : file.name.replace(/\.[^.]+$/, ''))
      const nextAdjustments = project.adjustments ?? {}
      setAdjustments({
        brightness: typeof nextAdjustments.brightness === 'number' ? Math.max(0, Math.min(200, nextAdjustments.brightness)) : 100,
        contrast: typeof nextAdjustments.contrast === 'number' ? Math.max(0, Math.min(200, nextAdjustments.contrast)) : 100,
        saturation: typeof nextAdjustments.saturation === 'number' ? Math.max(0, Math.min(200, nextAdjustments.saturation)) : 100,
        hue: typeof nextAdjustments.hue === 'number' ? Math.max(-180, Math.min(180, nextAdjustments.hue)) : 0,
        warmth: typeof nextAdjustments.warmth === 'number' ? Math.max(0, Math.min(100, nextAdjustments.warmth)) : 0,
        grayscale: typeof nextAdjustments.grayscale === 'number' ? Math.max(0, Math.min(100, nextAdjustments.grayscale)) : 0,
      })
      undoRef.current = {}
      redoRef.current = {}
      setNotice(`Loaded ${restored.length} editable layers from ${file.name}.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open this PixelWave project.')
    }
  }

  const handleProjectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void openProject(file)
    event.target.value = ''
  }

  const exportImage = () => {
    if (!documentSize.width) return setNotice('Open an image before exporting.')
    const output = createLayerCanvas(documentSize.width, documentSize.height)
    const context = output.getContext('2d')
    if (!context) return setNotice('Export canvas is unavailable.')
    if (exportFormat === 'image/jpeg') {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, output.width, output.height)
    }
    context.filter = `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturation}%) hue-rotate(${adjustments.hue}deg) sepia(${adjustments.warmth}%) grayscale(${adjustments.grayscale}%)`
    for (const layer of layersRef.current) {
      if (!layer.visible) continue
      context.globalAlpha = layer.opacity / 100
      context.globalCompositeOperation = layer.blendMode
      context.drawImage(layer.canvas, 0, 0)
    }
    context.globalCompositeOperation = 'source-over'
    context.filter = 'none'
    output.toBlob((blob) => {
      if (!blob) return setNotice('Image export failed.')
      const actualType = blob.type || 'image/png'
      const extension = actualType === 'image/jpeg' ? 'jpg' : actualType === 'image/webp' ? 'webp' : 'png'
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${documentName || 'pixelwave-artwork'}.${extension}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`Exported ${extension.toUpperCase()} successfully.`)
    }, exportFormat, exportFormat === 'image/png' ? undefined : 0.92)
  }

  const canEdit = documentSize.width > 0
  return (
    <main className="studio-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="PixelWave home"><span className="brand-mark">P</span><span>pixel<span>wave</span></span></a>
        <div className="document-title"><span className="live-dot" />{documentName}<small>{canEdit ? `${documentSize.width} × ${documentSize.height}` : 'No document open'}</small></div>
        {embedded && profile && <div className="profile-identity" aria-label={profile.displayName || profile.username || 'TIKORA profile'}>{profile.avatarUrl ? <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span>{(profile.displayName || profile.username || 'P').slice(0, 1).toUpperCase()}</span>}<small>{profile.displayName || profile.username || 'Creator'}</small></div>}
        <div className="top-actions">
          {embedded && <button className="quiet-button" onClick={onClose}>← <span>Back to TIKORA</span></button>}
          <button className="quiet-button" onClick={undo} disabled={!canEdit} title="Undo">↶ <span>Undo</span></button>
          <button className="quiet-button" onClick={redo} disabled={!canEdit} title="Redo">↷ <span>Redo</span></button>
          <select className="export-format-select" aria-label="Export format" value={exportFormat} onChange={(event) => setExportFormat(event.target.value as ExportFormat)} disabled={!canEdit}><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select>
          <button className="primary-button" onClick={exportImage} disabled={!canEdit}>Export <span>↗</span></button>
        </div>
      </header>

      <div className="workspace">
        <aside className="tool-rail" aria-label="Editing tools">
          <div className="rail-label">TOOLS</div>
          {toolItems.map((item) => (
            <button key={item.id} className={tool === item.id ? 'tool-button selected' : 'tool-button'} onClick={() => setTool(item.id)} title={item.label} aria-label={item.label}>
              <span>{item.glyph}</span><small>{item.label}</small>
            </button>
          ))}
          <div className="rail-divider" />
          <label className="color-swatch" title="Brush colour"><input type="color" value={brushColor} onChange={(event) => setBrushColor(event.target.value)} /></label>
          <span className="rail-caption">COLOR</span>
        </aside>

        <section className="canvas-area">
          <div className="canvas-toolbar">
            <details className="new-canvas-menu"><summary className="toolbar-button">＋ New canvas</summary><div className="new-canvas-popover"><label>Width<input type="number" min="1" max="16000" value={newCanvasWidth} onChange={(event) => setNewCanvasWidth(Number(event.target.value))} /></label><label>Height<input type="number" min="1" max="16000" value={newCanvasHeight} onChange={(event) => setNewCanvasHeight(Number(event.target.value))} /></label><button className="primary-button" onClick={(event) => { createBlankDocument(); event.currentTarget.closest('details')?.removeAttribute('open') }}>Create canvas</button></div></details>
            <button className="toolbar-button" onClick={() => fileRef.current?.click()}>＋ Open image</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleFile} />
            <button className="toolbar-button" onClick={() => projectFileRef.current?.click()}>Open .pxw</button>
            <input ref={projectFileRef} type="file" accept=".pxw,application/json" hidden onChange={handleProjectFile} />
            <button className="toolbar-button" onClick={saveProject} disabled={!canEdit}>Save project</button>
            <span className="toolbar-separator" />
            <label className="compact-control">Brush <input type="range" min="1" max="160" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} /><b>{brushSize}px</b></label>
            <label className="compact-control">Hex <input className="hex-color-input" aria-label="Brush hex color" value={brushColor} maxLength={7} onChange={(event) => { const value = event.target.value; if (/^#[0-9a-fA-F]{6}$/.test(value)) setBrushColor(value) }} /></label>
            {tool === 'brush' && <label className="compact-control">Preset <select className="toolbar-select" value={brushPreset} onChange={(event) => setBrushPreset(event.target.value as BrushPreset)}>{(['Hard Round', 'Soft Airbrush', 'Ink Pen', 'Pencil', 'Dry Media'] as const).map((preset) => <option key={preset}>{preset}</option>)}</select></label>}
            {tool === 'text' && <label className="compact-control">Text <input className="text-entry" value={textValue} onChange={(event) => setTextValue(event.target.value)} /></label>}
            {tool === 'text' && <label className="compact-control">Size <input type="number" min="8" max="300" value={textSize} onChange={(event) => setTextSize(Number(event.target.value))} /></label>}
            <div className="zoom-control"><button onClick={() => setZoom((value) => Math.max(10, value - 10))}>−</button><span>{zoom}%</span><button onClick={() => setZoom((value) => Math.min(300, value + 10))}>＋</button></div>
          </div>
          <div className="canvas-scroll">
            <div className={canEdit ? 'canvas-frame has-document' : 'canvas-frame empty'} style={canEdit ? { width: documentSize.width * zoom / 100, height: documentSize.height * zoom / 100 } : undefined}>
              {canEdit ? (
                <canvas
                  ref={stageRef}
                  className="document-canvas"
                  style={{ width: documentSize.width * zoom / 100, height: documentSize.height * zoom / 100, cursor: tool === 'move' ? 'grab' : 'crosshair' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onLostPointerCapture={onPointerUp}
                />
              ) : (
                <div className="welcome-panel">
                  <div className="welcome-icon">✳</div>
                  <p className="eyebrow">YOUR CREATIVE CANVAS</p>
                  <h1>Make something<br /><em>unforgettable.</em></h1>
                  <p>Bring your ideas into focus with a powerful, fluid creative workspace.</p>
                  <button className="primary-button large" onClick={() => fileRef.current?.click()}>Open your first image <span>↗</span></button>
                  <small>PNG · JPEG · WebP · GIF preview not yet supported for editing</small>
                </div>
              )}
            </div>
          </div>
          <footer className="statusbar"><span><i />{notice}</span><span>{canEdit ? `Layer: ${activeLayer?.name ?? '—'} · ${tool}` : 'PixelWave Studio'}</span></footer>
        </section>

        <aside className="properties-panel">
          <div className="panel-tabs"><span className="active">LAYERS</span><span>ADJUSTMENTS</span></div>
          <section className="panel-section">
            <div className="panel-heading"><div><small>DOCUMENT</small><h2>Layers</h2></div><button className="icon-button" onClick={addLayer} disabled={!canEdit} title="Add layer">＋</button></div>
            <div className="layer-list">
              {layers.slice().reverse().map((layer) => (
                <div key={layer.id} className={activeLayerId === layer.id ? 'layer-row active' : 'layer-row'}>
                  <button className="layer-select" onClick={() => setActiveLayerId(layer.id)}><span className="layer-thumb">▧</span></button>
                  <input className="layer-name-input" aria-label={`Layer name for ${layer.name}`} value={layer.name} onFocus={() => setActiveLayerId(layer.id)} onChange={(event) => updateLayer(layer.id, { name: event.target.value.slice(0, 80) })} />
                  <button className="visibility-button" onClick={() => moveLayer(layer.id, 1)} disabled={layers.findIndex((item) => item.id === layer.id) === layers.length - 1} title="Move layer up">↑</button>
                  <button className="visibility-button" onClick={() => moveLayer(layer.id, -1)} disabled={layers.findIndex((item) => item.id === layer.id) === 0} title="Move layer down">↓</button>
                  <button className={layer.visible ? 'visibility-button' : 'visibility-button hidden'} onClick={() => updateLayer(layer.id, { visible: !layer.visible })} title={layer.visible ? 'Hide layer' : 'Show layer'}>◉</button>
                  <button className="visibility-button delete-layer" onClick={() => deleteLayer(layer.id)} title="Delete layer">×</button>
                </div>
              ))}
              {!layers.length && <p className="empty-note">Open an image to create your first layer.</p>}
            </div>
            {activeLayer && <>
              <label className="property-label">Layer opacity <strong>{activeLayer.opacity}%</strong><input type="range" min="0" max="100" value={activeLayer.opacity} onChange={(event) => updateLayer(activeLayer.id, { opacity: Number(event.target.value) })} /></label>
              <label className="property-label">Blend mode<select className="property-select" value={activeLayer.blendMode} onChange={(event) => updateLayer(activeLayer.id, { blendMode: event.target.value as GlobalCompositeOperation })}>{BLEND_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</select></label>
            </>}
          </section>

          <section className="panel-section adjustment-section">
            <div className="panel-heading"><div><small>IMAGE CONTROL</small><h2>Adjustments</h2></div><button className="text-button" onClick={() => setAdjustments({ brightness: 100, contrast: 100, saturation: 100, hue: 0, warmth: 0, grayscale: 0 })}>Reset</button></div>
            <label className="property-label">Creative look<select className="property-select" defaultValue="PixelWave Original" onChange={(event) => { const preset = LOOK_PRESETS.find((item) => item.name === event.target.value); if (preset) setAdjustments(preset.values) }}>{LOOK_PRESETS.map((preset) => <option key={preset.name}>{preset.name}</option>)}</select></label>
            {(['brightness', 'contrast', 'saturation'] as const).map((key) => (
              <label className="property-label" key={key}><span>{key[0].toUpperCase() + key.slice(1)}</span><strong>{adjustments[key]}%</strong><input type="range" min="0" max="200" value={adjustments[key]} onChange={(event) => setAdjustments((current) => ({ ...current, [key]: Number(event.target.value) }))} /></label>
            ))}
            <label className="property-label">Hue <strong>{adjustments.hue}°</strong><input type="range" min="-180" max="180" value={adjustments.hue} onChange={(event) => setAdjustments((current) => ({ ...current, hue: Number(event.target.value) }))} /></label>
            <label className="property-label">Warmth <strong>{adjustments.warmth}%</strong><input type="range" min="0" max="100" value={adjustments.warmth} onChange={(event) => setAdjustments((current) => ({ ...current, warmth: Number(event.target.value) }))} /></label>
            <label className="property-label">Monochrome <strong>{adjustments.grayscale}%</strong><input type="range" min="0" max="100" value={adjustments.grayscale} onChange={(event) => setAdjustments((current) => ({ ...current, grayscale: Number(event.target.value) }))} /></label>
          </section>
          <section className="panel-section tips-section"><small>PIXELWAVE TIP</small><p>Keep edits on separate layers. You can change visibility and opacity without flattening your artwork.</p></section>
        </aside>
      </div>
    </main>
  )
}
