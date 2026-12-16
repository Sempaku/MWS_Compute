import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  HardDrive,
  Network,
  Search,
  Server,
} from 'lucide-react';
import {
  calculateReservationPricing,
  NETWORK_LABELS,
  TARIFF_CONFIG,
  WORKLOAD_LABELS,
} from '../../data/mtsClusters';
import {
  ComputeReservation,
  DepartmentQuota,
  GpuCluster,
  NewBookingPayload,
  TariffPlan,
  WorkloadProfile,
} from '../../types/compute';

interface ClusterAllocatorProps {
  clusters: GpuCluster[];
  departments: DepartmentQuota[];
  reservations: ComputeReservation[];
  onCreateReservation: (payload: NewBookingPayload) => void;
  onNavigateToBookings: () => void;
}

const GPU_COUNT_OPTIONS = [1, 2, 4, 8, 16, 32];

const DURATION_PRESETS = [
  { label: '12 ч', hours: 12 },
  { label: '24 ч', hours: 24 },
  { label: '72 ч', hours: 72 },
  { label: '7 дней', hours: 168 },
  { label: '30 дней', hours: 720 },
];

const DOCKER_IMAGES: Record<WorkloadProfile, string[]> = {
  llm_training: [
    'registry.mws.ru/ai-core/pytorch:2.5-cu124-ib',
    'registry.mws.ru/ai-core/megatron-lm:24.09',
  ],
  inference_rag: [
    'registry.mws.ru/voice/vllm-h200:0.6.4',
    'registry.mws.ru/stroki/triton-tts:24.08',
  ],
  computer_vision: [
    'registry.mws.ru/kion/tensorrt-cv:24.10',
    'registry.mws.ru/ai-core/deepstream:7.0',
  ],
  fine_tuning: [
    'registry.mws.ru/fintech/dgl-a100:2.4',
    'registry.mws.ru/ai-core/axolotl-qlora:0.5',
  ],
};

function formatRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU').format(amount) + ' ₽';
}

export const ClusterAllocator: React.FC<ClusterAllocatorProps> = ({
  clusters,
  departments,
  reservations,
  onCreateReservation,
  onNavigateToBookings,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [workloadFilter, setWorkloadFilter] = useState<WorkloadProfile | 'all'>('all');

  const [selectedClusterId, setSelectedClusterId] = useState<string>(clusters[0]?.id ?? '');
  const [projectTitle, setProjectTitle] = useState('MWS-LLM FineTune Ru-Corpus');
  const [departmentId, setDepartmentId] = useState<string>(departments[0]?.id ?? '');
  const [ownerName, setOwnerName] = useState<string>(departments[0]?.leadEngineer ?? 'Артём Волков');
  const [workload, setWorkload] = useState<WorkloadProfile>('llm_training');
  const [gpuCount, setGpuCount] = useState<number>(8);
  const [nvmeStorageTb, setNvmeStorageTb] = useState<number>(12);
  const [tariffPlan, setTariffPlan] = useState<TariffPlan>('on_demand');
  const [durationHours, setDurationHours] = useState<number>(48);
  const [startAt, setStartAt] = useState<string>(() => {
    const now = new Date();
    const rounded = new Date(now);
    // datetime-local у нас по сути по часам — округляем вверх, иначе «сейчас» уже в прошлом для слота
    if (
      rounded.getMinutes() > 0 ||
      rounded.getSeconds() > 0 ||
      rounded.getMilliseconds() > 0
    ) {
      rounded.setHours(rounded.getHours() + 1);
    }
    rounded.setMinutes(0, 0, 0);
    const y = rounded.getFullYear();
    const mo = String(rounded.getMonth() + 1).padStart(2, '0');
    const d = String(rounded.getDate()).padStart(2, '0');
    const h = String(rounded.getHours()).padStart(2, '0');
    return `${y}-${mo}-${d}T${h}:00`;
  });
  const [priority, setPriority] = useState<'standard' | 'high'>('standard');
  const [dockerImage, setDockerImage] = useState<string>(DOCKER_IMAGES.llm_training[0]);

  const [formError, setFormError] = useState<string | null>(null);
  const [lastBookedId, setLastBookedId] = useState<string | null>(null);

  // занятость кластера: только active/scheduled — paused/completed GPU снова свободны
  const clusterAvailability = useMemo(() => {
    const map: Record<string, { used: number; free: number }> = {};
    for (const cluster of clusters) {
      const used = reservations
        .filter(
          (r) =>
            r.clusterId === cluster.id &&
            (r.status === 'active' || r.status === 'scheduled')
        )
        .reduce((acc, r) => acc + r.gpuCount, 0);
      map[cluster.id] = {
        used,
        free: Math.max(0, cluster.totalGpus - used),
      };
    }
    return map;
  }, [clusters, reservations]);

  const departmentUsage = useMemo(() => {
    const map: Record<string, { gpusUsed: number; spendRub: number }> = {};
    for (const dept of departments) {
      const deptBookings = reservations.filter((r) => r.departmentId === dept.id);
      // GPU — только занятые слоты; spend — сумма totalCostRub по всем броням отдела
      const gpusUsed = deptBookings
        .filter((r) => r.status === 'active' || r.status === 'scheduled')
        .reduce((acc, r) => acc + r.gpuCount, 0);
      const spendRub = deptBookings.reduce((acc, r) => acc + r.totalCostRub, 0);
      map[dept.id] = { gpusUsed, spendRub };
    }
    return map;
  }, [departments, reservations]);

  const regions = useMemo(() => {
    const unique = Array.from(new Set(clusters.map((c) => c.region)));
    return ['all', ...unique];
  }, [clusters]);

  const filteredClusters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clusters.filter((c) => {
      const matchesRegion = regionFilter === 'all' || c.region === regionFilter;
      const matchesWorkload =
        workloadFilter === 'all' || c.supportedWorkloads.includes(workloadFilter);
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.gpuModel.toLowerCase().includes(q) ||
        c.datacenter.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q);
      return matchesRegion && matchesWorkload && matchesSearch;
    });
  }, [clusters, regionFilter, workloadFilter, searchQuery]);

  const selectedCluster =
    clusters.find((c) => c.id === selectedClusterId) ?? clusters[0];
  const selectedAvailability = clusterAvailability[selectedCluster.id] ?? {
    used: 0,
    free: selectedCluster.totalGpus,
  };
  const selectedDepartment =
    departments.find((d) => d.id === departmentId) ?? departments[0];
  const selectedDeptUsage = departmentUsage[selectedDepartment.id] ?? {
    gpusUsed: 0,
    spendRub: 0,
  };

  const pricing = useMemo(
    () =>
      calculateReservationPricing(
        selectedCluster,
        gpuCount,
        nvmeStorageTb,
        durationHours,
        tariffPlan
      ),
    [selectedCluster, gpuCount, nvmeStorageTb, durationHours, tariffPlan]
  );

  const handleSelectCluster = (cluster: GpuCluster) => {
    setSelectedClusterId(cluster.id);
    setFormError(null);
    setLastBookedId(null);
    const free = clusterAvailability[cluster.id]?.free ?? cluster.totalGpus;
    // после смены кластера не оставляем gpuCount больше свободного пула
    if (gpuCount > free && free > 0) {
      const validSizes = GPU_COUNT_OPTIONS.filter((n) => n <= free);
      setGpuCount(validSizes[validSizes.length - 1] ?? 1);
    }
    // workload с прошлого кластера мог не поддерживаться — берём первый из списка кластера
    if (!cluster.supportedWorkloads.includes(workload)) {
      const fallback = cluster.supportedWorkloads[0];
      setWorkload(fallback);
      setDockerImage(DOCKER_IMAGES[fallback][0]);
    }
  };

  const handleDepartmentChange = (newDeptId: string) => {
    setDepartmentId(newDeptId);
    const dept = departments.find((d) => d.id === newDeptId);
    if (dept) {
      setOwnerName(dept.leadEngineer);
    }
    setFormError(null);
  };

  const handleWorkloadChange = (nextWorkload: WorkloadProfile) => {
    setWorkload(nextWorkload);
    setDockerImage(DOCKER_IMAGES[nextWorkload][0]);
  };

  const handleTariffChange = (plan: TariffPlan) => {
    setTariffPlan(plan);
    // тариф со скидкой требует долгую бронь — подтягиваем duration, иначе смысл резерва теряется
    if (plan === 'reserved_7d' && durationHours < 168) {
      setDurationHours(168);
    } else if (plan === 'reserved_30d' && durationHours < 720) {
      setDurationHours(720);
    }
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastBookedId(null);

    if (!projectTitle.trim()) {
      setFormError('Укажите название проекта или ML-эксперимента.');
      return;
    }
    if (!ownerName.trim()) {
      setFormError('Укажите ответственного инженера.');
      return;
    }
    // дальше жёсткие лимиты: свободные GPU, квота отдела, бюджет ЦФО, мин. часы тарифа
    if (gpuCount > selectedAvailability.free) {
      setFormError(
        `В кластере ${selectedCluster.name} свободно только ${selectedAvailability.free} GPU.`
      );
      return;
    }
    const projectedDeptGpus = selectedDeptUsage.gpusUsed + gpuCount;
    if (projectedDeptGpus > selectedDepartment.maxGpuQuota) {
      setFormError(
        `Превышена квота подразделения «${selectedDepartment.name}»: доступно ${
          selectedDepartment.maxGpuQuota - selectedDeptUsage.gpusUsed
        } из ${selectedDepartment.maxGpuQuota} GPU.`
      );
      return;
    }
    const projectedSpend = selectedDeptUsage.spendRub + pricing.totalCostRub;
    if (projectedSpend > selectedDepartment.monthlyBudgetRub) {
      setFormError(
        `Превышен месячный бюджет подразделения (${formatRub(
          selectedDepartment.monthlyBudgetRub
        )}). Уменьшите длительность или количество GPU.`
      );
      return;
    }
    if (tariffPlan === 'reserved_7d' && durationHours < 168) {
      setFormError('Тариф «Резерв 7+ дней» требует длительность от 168 часов.');
      return;
    }
    if (tariffPlan === 'reserved_30d' && durationHours < 720) {
      setFormError('Тариф «Резерв 30+ дней» требует длительность от 720 часов.');
      return;
    }

    onCreateReservation({
      projectTitle: projectTitle.trim(),
      clusterId: selectedCluster.id,
      departmentId: selectedDepartment.id,
      ownerName: ownerName.trim(),
      workload,
      gpuCount,
      nvmeStorageTb,
      tariffPlan,
      startAt,
      durationHours,
      dockerImage,
      priority,
    });

    setLastBookedId(selectedCluster.name);
  };

  const remainingDeptGpus = Math.max(
    0,
    selectedDepartment.maxGpuQuota - selectedDeptUsage.gpusUsed
  );
  const remainingDeptBudget = Math.max(
    0,
    selectedDepartment.monthlyBudgetRub - selectedDeptUsage.spendRub
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по кластеру, модели GPU или ЦОД..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {regions.map((region) => (
              <button
                key={region}
                type="button"
                onClick={() => setRegionFilter(region)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  regionFilter === region
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {region === 'all' ? 'Все ЦОД' : region}
              </button>
            ))}
          </div>

          <select
            aria-label="Профиль нагрузки"
            value={workloadFilter}
            onChange={(e) =>
              setWorkloadFilter(e.target.value as WorkloadProfile | 'all')
            }
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 cursor-pointer"
          >
            <option value="all">Любой тип нагрузки</option>
            {Object.entries(WORKLOAD_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-semibold text-slate-900">
              Доступные GPU-кластеры МТС
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              Найдено: {filteredClusters.length} из {clusters.length}
            </span>
          </div>

          {filteredClusters.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <Server className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">
                Подходящих кластеров не найдено
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Измените фильтр региона или сбросьте строку поиска.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setRegionFilter('all');
                  setWorkloadFilter('all');
                }}
                className="mt-4 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Сбросить фильтры
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredClusters.map((cluster) => {
                const avail = clusterAvailability[cluster.id] ?? {
                  used: 0,
                  free: cluster.totalGpus,
                };
                const isSelected = cluster.id === selectedCluster.id;
                const utilizationPct = Math.round(
                  (avail.used / cluster.totalGpus) * 100
                );

                return (
                  <button
                    key={cluster.id}
                    type="button"
                    onClick={() => handleSelectCluster(cluster)}
                    className={`w-full text-left bg-white rounded-xl p-5 border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-red-600 ring-2 ring-red-600/10 bg-red-50/40'
                        : 'border-slate-200 hover:border-slate-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span>{cluster.datacenter}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cluster.region}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cluster.architecture}</span>
                        </div>
                        <h3 className="text-lg font-semibold text-slate-900 tracking-tight">
                          {cluster.gpuModel}
                        </h3>
                        <p className="text-xs font-mono text-slate-500">
                          {cluster.name} · {cluster.interconnectNote}
                        </p>
                      </div>

                      <div className="sm:text-right shrink-0">
                        <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                          {formatRub(cluster.hourlyRateRubPerGpu)}
                          <span className="text-xs font-sans font-normal text-slate-500">
                            {' '}
                            / GPU·ч
                          </span>
                        </div>
                        <div
                          className={`text-xs font-medium tabular-nums mt-0.5 ${
                            avail.free === 0
                              ? 'text-red-600'
                              : avail.free <= 8
                              ? 'text-amber-600'
                              : 'text-emerald-700'
                          }`}
                        >
                          {avail.free > 0
                            ? `Свободно ${avail.free} из ${cluster.totalGpus} GPU`
                            : `Нет свободных GPU (${cluster.totalGpus} занято)`}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t border-slate-100 text-xs">
                      <div className="flex items-center gap-2 text-slate-600">
                        <Cpu className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="tabular-nums">
                          {cluster.vramPerGpuGb} ГБ VRAM · {cluster.fp16TflopsPerGpu}{' '}
                          TFLOPS
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <Network className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {NETWORK_LABELS[cluster.networkFabric]}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-600">
                        <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="tabular-nums">
                          Пул NVMe {cluster.nvmePoolTb} ТБ
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${
                            utilizationPct >= 90
                              ? 'bg-red-600'
                              : utilizationPct >= 65
                              ? 'bg-amber-500'
                              : 'bg-slate-800'
                          }`}
                          style={{ width: `${utilizationPct}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-500 w-16 text-right">
                        {utilizationPct}% занято
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 xl:sticky xl:top-6"
        >
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Конфигуратор резервирования</p>
              <h3 className="text-lg font-semibold text-slate-900 mt-0.5">
                {selectedCluster.name}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedCluster.gpuModel} · {selectedCluster.region}
              </p>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 block">Доступно сейчас</span>
              <span className="text-base font-semibold font-mono tabular-nums text-slate-900">
                {selectedAvailability.free} GPU
              </span>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Название ML-проекта или эксперимента
              </label>
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="Например: Cotype-34B SFT Pipeline"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Подразделение (ЦФО)
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 cursor-pointer"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Остаток квоты: {remainingDeptGpus} GPU · {formatRub(remainingDeptBudget)}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Ответственный инженер
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Профиль нагрузки
              </label>
              <select
                value={workload}
                onChange={(e) =>
                  handleWorkloadChange(e.target.value as WorkloadProfile)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 cursor-pointer"
              >
                {selectedCluster.supportedWorkloads.map((w) => (
                  <option key={w} value={w}>
                    {WORKLOAD_LABELS[w]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Образ контейнера (Registry)
              </label>
              <select
                value={dockerImage}
                onChange={(e) => setDockerImage(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 cursor-pointer"
              >
                {DOCKER_IMAGES[workload].map((img) => (
                  <option key={img} value={img}>
                    {img.replace('registry.mws.ru/', '')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                Количество ускорителей (GPU)
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {pricing.totalVramGb} ГБ VRAM суммарно
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {GPU_COUNT_OPTIONS.map((count) => {
                const disabled = count > selectedAvailability.free;
                const active = gpuCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setGpuCount(count);
                      setFormError(null);
                    }}
                    className={`py-2 text-xs font-mono font-medium rounded-lg border transition-all active:scale-[0.98] tabular-nums ${
                      disabled
                        ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                        : active
                        ? 'bg-slate-900 border-slate-900 text-white cursor-pointer'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer'
                    }`}
                  >
                    {count}×
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                Быстрое хранилище NVMe
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-700">
                {nvmeStorageTb} ТБ
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={64}
              step={2}
              value={nvmeStorageTb}
              onChange={(e) => setNvmeStorageTb(Number(e.target.value))}
              className="w-full accent-red-600 cursor-pointer"
            />
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Начало бронирования
                </label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Длительность (часов)
                </label>
                <input
                  type="number"
                  min={1}
                  max={2160}
                  value={durationHours}
                  onChange={(e) =>
                    setDurationHours(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.hours}
                  type="button"
                  onClick={() => setDurationHours(preset.hours)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 ${
                    durationHours === preset.hours
                      ? 'bg-slate-100 border-slate-300 text-slate-900 font-medium'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Тарифная модель
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={priority === 'high'}
                  onChange={(e) =>
                    setPriority(e.target.checked ? 'high' : 'standard')
                  }
                  className="accent-red-600 rounded"
                />
                <span>Высокий SLA приоритет</span>
              </label>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {(Object.keys(TARIFF_CONFIG) as TariffPlan[]).map((planKey) => {
                const plan = TARIFF_CONFIG[planKey];
                const isSelected = tariffPlan === planKey;
                return (
                  <button
                    key={planKey}
                    type="button"
                    onClick={() => handleTariffChange(planKey)}
                    className={`text-left px-3 py-2 rounded-lg border transition-all active:scale-[0.99] cursor-pointer ${
                      isSelected
                        ? 'bg-red-50/40 border-[#E30611]'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        {plan.label}
                      </span>
                      {plan.discountRate > 0 && (
                        <span className="text-[11px] font-mono text-emerald-700 font-medium">
                          Экономия {Math.round(plan.discountRate * 100)}%
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {plan.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Вычислительная мощность</span>
              <span className="font-mono tabular-nums text-slate-900">
                {pricing.totalFp16Tflops.toLocaleString('ru-RU')} TFLOPS ·{' '}
                {pricing.estimatedPowerKw} кВт
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Почасовая ставка (GPU + NVMe)</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatRub(pricing.hourlyTotalRub)} / час
              </span>
            </div>
            {pricing.savingsRub > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Скидка за резервирование</span>
                <span className="font-mono tabular-nums">
                  −{formatRub(pricing.savingsRub)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
              <span className="text-sm font-medium text-slate-900">
                Итого за {durationHours} ч
              </span>
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatRub(pricing.totalCostRub)}
              </span>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {lastBookedId && (
            <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Мощность на {lastBookedId} успешно забронирована.</span>
              </div>
              <button
                type="button"
                onClick={onNavigateToBookings}
                className="font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                К списку <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={selectedAvailability.free === 0}
            className="w-full py-2.5 px-4 bg-[#E30611] hover:bg-[#C5050F] disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold rounded-lg transition-all active:scale-[0.99] shadow-xs cursor-pointer"
          >
            {selectedAvailability.free === 0
              ? 'Нет свободных GPU в кластере'
              : 'Забронировать мощность'}
          </button>
        </form>
      </div>
    </div>
  );
};
