import {
  ComputeReservation,
  DepartmentQuota,
  GpuCluster,
  TariffPlan,
  WorkloadProfile,
} from '../types/compute';

export const WORKLOAD_LABELS: Record<WorkloadProfile, string> = {
  llm_training: 'Обучение LLM',
  inference_rag: 'Инференс и RAG',
  computer_vision: 'Компьютерное зрение',
  fine_tuning: 'Дообучение LoRA',
};

// скидка привязана к минимальной длительности (168/720 ч) — форма и submit это дублируют
export const TARIFF_CONFIG: Record<
  TariffPlan,
  { label: string; discountRate: number; description: string }
> = {
  on_demand: {
    label: 'Почасовой (On-Demand)',
    discountRate: 0,
    description: 'Гибкий старт и мгновенное освобождение без обязательств',
  },
  reserved_7d: {
    label: 'Резерв 7+ дней (−15%)',
    discountRate: 0.15,
    description: 'Скидка 15% при бронировании от 168 часов с гарантией слота',
  },
  reserved_30d: {
    label: 'Резерв 30+ дней (−28%)',
    discountRate: 0.28,
    description: 'Выделенная квота для длительного pre-training и пайплайнов',
  },
};

export const NETWORK_LABELS: Record<GpuCluster['networkFabric'], string> = {
  infiniband_400: 'InfiniBand NDR 400 Гбит/с',
  rocev2_200: 'RoCEv2 200 Гбит/с',
  ethernet_100: 'Ethernet 100 Гбит/с',
};

export const MTS_CLUSTERS: GpuCluster[] = [
  {
    id: 'cl-h100-av',
    name: 'MWS-Avantage-H100-01',
    datacenter: 'ЦОД МТС Avantage',
    region: 'Москва',
    gpuModel: 'NVIDIA H100 80GB SXM5',
    architecture: 'Hopper',
    vramPerGpuGb: 80,
    fp16TflopsPerGpu: 989,
    powerWattsPerGpu: 700,
    totalGpus: 64,
    networkFabric: 'infiniband_400',
    nvmePoolTb: 240,
    hourlyRateRubPerGpu: 680,
    supportedWorkloads: ['llm_training', 'fine_tuning', 'inference_rag'],
    interconnectNote: 'NVLink 900 ГБ/с · Кластер для распределённого обучения',
  },
  {
    id: 'cl-h200-gb',
    name: 'MWS-GreenBush-H200-02',
    datacenter: 'ЦОД МТС GreenBush',
    region: 'Зеленоград',
    gpuModel: 'NVIDIA H200 141GB HBM3e',
    architecture: 'Hopper',
    vramPerGpuGb: 141,
    fp16TflopsPerGpu: 989,
    powerWattsPerGpu: 700,
    totalGpus: 32,
    networkFabric: 'infiniband_400',
    nvmePoolTb: 180,
    hourlyRateRubPerGpu: 940,
    supportedWorkloads: ['llm_training', 'inference_rag', 'fine_tuning'],
    interconnectNote: 'Увеличенная память HBM3e 4.8 ТБ/с для 70B+ моделей',
  },
  {
    id: 'cl-a100-av',
    name: 'MWS-Avantage-A100-04',
    datacenter: 'ЦОД МТС Avantage',
    region: 'Москва',
    gpuModel: 'NVIDIA A100 80GB SXM4',
    architecture: 'Ampere',
    vramPerGpuGb: 80,
    fp16TflopsPerGpu: 312,
    powerWattsPerGpu: 400,
    totalGpus: 96,
    networkFabric: 'rocev2_200',
    nvmePoolTb: 320,
    hourlyRateRubPerGpu: 340,
    supportedWorkloads: ['llm_training', 'fine_tuning', 'computer_vision', 'inference_rag'],
    interconnectNote: 'Сбалансированные узлы по 8×GPU с поддержкой MIG',
  },
  {
    id: 'cl-l40s-nsk',
    name: 'MWS-Sibir-L40S-01',
    datacenter: 'ЦОД МТС Сибирь',
    region: 'Новосибирск',
    gpuModel: 'NVIDIA L40S 48GB GDDR6',
    architecture: 'Ada Lovelace',
    vramPerGpuGb: 48,
    fp16TflopsPerGpu: 362,
    powerWattsPerGpu: 350,
    totalGpus: 48,
    networkFabric: 'ethernet_100',
    nvmePoolTb: 140,
    hourlyRateRubPerGpu: 210,
    supportedWorkloads: ['inference_rag', 'computer_vision', 'fine_tuning'],
  interconnectNote: 'Оптимизирован для видеоаналитики KION и инференса FP8',
  },
  {
    id: 'cl-a100-spb',
    name: 'MWS-Neva-A100-03',
    datacenter: 'ЦОД МТС Нева',
    region: 'Санкт-Петербург',
    gpuModel: 'NVIDIA A100 80GB PCIe',
    architecture: 'Ampere',
    vramPerGpuGb: 80,
    fp16TflopsPerGpu: 312,
    powerWattsPerGpu: 300,
    totalGpus: 40,
    networkFabric: 'ethernet_100',
    nvmePoolTb: 120,
    hourlyRateRubPerGpu: 295,
    supportedWorkloads: ['computer_vision', 'inference_rag', 'fine_tuning'],
    interconnectNote: 'Низкая задержка для регионального инференса и NLP',
  },
];

export const MTS_DEPARTMENTS: DepartmentQuota[] = [
  {
    id: 'mts-ai',
    name: 'МТС AI · LLM Core Lab',
    costCenterCode: 'CC-4102',
    maxGpuQuota: 48,
    monthlyBudgetRub: 4800000,
    leadEngineer: 'Артём Волков',
  },
  {
    id: 'kion-ml',
    name: 'KION · Видеоаналитика и RecSys',
    costCenterCode: 'CC-2840',
    maxGpuQuota: 24,
    monthlyBudgetRub: 1850000,
    leadEngineer: 'Мария Соколова',
  },
  {
    id: 'mts-bank',
    name: 'МТС Банк · Anti-Fraud & Risk AI',
    costCenterCode: 'CC-5510',
    maxGpuQuota: 32,
    monthlyBudgetRub: 2600000,
    leadEngineer: 'Денис Орлов',
  },
  {
    id: 'mts-digital',
    name: 'МТС Диджитал · Speech & Voice',
    costCenterCode: 'CC-3390',
    maxGpuQuota: 28,
    monthlyBudgetRub: 2100000,
    leadEngineer: 'Елена Морозова',
  },
  {
    id: 'stroki-nlp',
    name: 'Строки · Синтез речи и NLP',
    costCenterCode: 'CC-1925',
    maxGpuQuota: 16,
    monthlyBudgetRub: 980000,
    leadEngineer: 'Игорь Кузнецов',
  },
];

export const NVME_RATE_PER_TB_HOUR = 0.45;

export function calculateReservationPricing(
  cluster: GpuCluster,
  gpuCount: number,
  nvmeStorageTb: number,
  durationHours: number,
  tariffPlan: TariffPlan
) {
  const discount = TARIFF_CONFIG[tariffPlan].discountRate;
  const gpuHourly = cluster.hourlyRateRubPerGpu * gpuCount * (1 - discount);
  const storageHourly = nvmeStorageTb * NVME_RATE_PER_TB_HOUR;
  // почасовая = GPU со скидкой тарифа + NVMe; итог и savings — в рублях с округлением
  const hourlyTotalRub = Math.round(gpuHourly + storageHourly);
  const totalCostRub = Math.round(hourlyTotalRub * durationHours);
  const savingsRub = Math.round(
    (cluster.hourlyRateRubPerGpu * gpuCount * discount) * durationHours
  );

  return {
    hourlyTotalRub,
    totalCostRub,
    savingsRub,
    totalVramGb: gpuCount * cluster.vramPerGpuGb,
    totalFp16Tflops: gpuCount * cluster.fp16TflopsPerGpu,
    estimatedPowerKw: Number(((gpuCount * cluster.powerWattsPerGpu) / 1000).toFixed(1)),
  };
}

// стартовый набор для демо и fallback localStorage — разные статусы, чтобы UI было что показать
export const INITIAL_RESERVATIONS: ComputeReservation[] = [
  {
    id: 'RES-2026-0841',
    projectTitle: 'Cotype-70B Pretrain Stage 3',
    clusterId: 'cl-h100-av',
    departmentId: 'mts-ai',
    ownerName: 'Артём Волков',
    workload: 'llm_training',
    gpuCount: 16,
    nvmeStorageTb: 24,
    tariffPlan: 'reserved_7d',
    startAt: '2026-12-14T08:00',
    durationHours: 168,
    hourlyTotalRub: 9259,
    totalCostRub: 1555512,
    status: 'active',
    createdAt: '2026-12-13T16:20:00Z',
    dockerImage: 'registry.mws.ru/ai-core/pytorch:2.5-cu124-ib',
    priority: 'high',
  },
  {
    id: 'RES-2026-0842',
    projectTitle: 'KION Dubbing LipSync v2',
    clusterId: 'cl-l40s-nsk',
    departmentId: 'kion-ml',
    ownerName: 'Мария Соколова',
    workload: 'computer_vision',
    gpuCount: 8,
    nvmeStorageTb: 10,
    tariffPlan: 'on_demand',
    startAt: '2026-12-14T10:00',
    durationHours: 48,
    hourlyTotalRub: 1685,
    totalCostRub: 80880,
    status: 'active',
    createdAt: '2026-12-14T06:15:00Z',
    dockerImage: 'registry.mws.ru/kion/tensorrt-cv:24.10',
    priority: 'standard',
  },
  {
    id: 'RES-2026-0843',
    projectTitle: 'AntiFraud Graph Transformer',
    clusterId: 'cl-a100-av',
    departmentId: 'mts-bank',
    ownerName: 'Денис Орлов',
    workload: 'fine_tuning',
    gpuCount: 8,
    nvmeStorageTb: 6,
    tariffPlan: 'on_demand',
    startAt: '2026-12-14T18:00',
    durationHours: 24,
    hourlyTotalRub: 2723,
    totalCostRub: 65352,
    status: 'scheduled',
    createdAt: '2026-12-14T07:45:00Z',
    dockerImage: 'registry.mws.ru/fintech/dgl-a100:2.4',
    priority: 'high',
  },
  {
    id: 'RES-2026-0844',
    projectTitle: 'Voice RAG Assistant Quantization',
    clusterId: 'cl-h200-gb',
    departmentId: 'mts-digital',
    ownerName: 'Елена Морозова',
    workload: 'inference_rag',
    gpuCount: 4,
    nvmeStorageTb: 8,
    tariffPlan: 'on_demand',
    startAt: '2026-12-13T14:00',
    durationHours: 36,
    hourlyTotalRub: 3764,
    totalCostRub: 135504,
    status: 'paused',
    createdAt: '2026-12-13T12:00:00Z',
    dockerImage: 'registry.mws.ru/voice/vllm-h200:0.6.4',
    priority: 'standard',
  },
  {
    id: 'RES-2026-0845',
    projectTitle: 'Audiobook TTS Prosody Evaluation',
    clusterId: 'cl-a100-spb',
    departmentId: 'stroki-nlp',
    ownerName: 'Игорь Кузнецов',
    workload: 'inference_rag',
    gpuCount: 4,
    nvmeStorageTb: 4,
    tariffPlan: 'on_demand',
    startAt: '2026-12-11T09:00',
    durationHours: 18,
    hourlyTotalRub: 1182,
    totalCostRub: 21276,
    status: 'completed',
    createdAt: '2026-12-11T08:10:00Z',
    dockerImage: 'registry.mws.ru/stroki/triton-tts:24.08',
    priority: 'standard',
  },
];
