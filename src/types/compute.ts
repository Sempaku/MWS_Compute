export type WorkloadProfile =
  | 'llm_training'
  | 'inference_rag'
  | 'computer_vision'
  | 'fine_tuning';

export type NetworkFabric = 'infiniband_400' | 'rocev2_200' | 'ethernet_100';

export type TariffPlan = 'on_demand' | 'reserved_7d' | 'reserved_30d';

export type ReservationStatus = 'active' | 'scheduled' | 'paused' | 'completed';

export interface GpuCluster {
  id: string;
  name: string;
  datacenter: string;
  region: string;
  gpuModel: string;
  architecture: 'Hopper' | 'Ampere' | 'Ada Lovelace';
  vramPerGpuGb: number;
  fp16TflopsPerGpu: number;
  powerWattsPerGpu: number;
  totalGpus: number;
  networkFabric: NetworkFabric;
  nvmePoolTb: number;
  hourlyRateRubPerGpu: number;
  supportedWorkloads: WorkloadProfile[];
  interconnectNote: string;
}

export interface DepartmentQuota {
  id: string;
  name: string;
  costCenterCode: string;
  maxGpuQuota: number;
  monthlyBudgetRub: number;
  leadEngineer: string;
}

// одна запись брони целиком: id, статус, посчитанные hourly/total — то, что лежит в state и localStorage
export interface ComputeReservation {
  id: string;
  projectTitle: string;
  clusterId: string;
  departmentId: string;
  ownerName: string;
  workload: WorkloadProfile;
  gpuCount: number;
  nvmeStorageTb: number;
  tariffPlan: TariffPlan;
  startAt: string;
  durationHours: number;
  hourlyTotalRub: number;
  totalCostRub: number;
  status: ReservationStatus;
  createdAt: string;
  dockerImage: string;
  priority: 'standard' | 'high';
}

// поля с формы конфигуратора — без id, статуса и цен (их считает App при создании)
export interface NewBookingPayload {
  projectTitle: string;
  clusterId: string;
  departmentId: string;
  ownerName: string;
  workload: WorkloadProfile;
  gpuCount: number;
  nvmeStorageTb: number;
  tariffPlan: TariffPlan;
  startAt: string;
  durationHours: number;
  dockerImage: string;
  priority: 'standard' | 'high';
}
