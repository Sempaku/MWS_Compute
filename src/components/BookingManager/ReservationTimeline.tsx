import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  Clock,
  Copy,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Terminal,
  Trash2,
  Wallet,
  Zap,
} from 'lucide-react';
import { TARIFF_CONFIG, WORKLOAD_LABELS } from '../../data/mtsClusters';
import {
  ComputeReservation,
  DepartmentQuota,
  GpuCluster,
  ReservationStatus,
} from '../../types/compute';

interface ReservationTimelineProps {
  reservations: ComputeReservation[];
  clusters: GpuCluster[];
  departments: DepartmentQuota[];
  onUpdateStatus: (id: string, nextStatus: ReservationStatus) => string | null;
  onExtendDuration: (id: string, extraHours: number) => void;
  onDeleteReservation: (id: string) => void;
  onNavigateToCatalog: () => void;
}

const STATUS_LABELS: Record<ReservationStatus, string> = {
  active: 'Активна',
  scheduled: 'Ожидает старта',
  paused: 'Приостановлена',
  completed: 'Завершена',
};

// пилюля статуса: фон/бордер и точка — держим в одном месте, в JSX только подстановка
const STATUS_BADGE: Record<ReservationStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  scheduled: 'bg-amber-50 text-amber-700 border-amber-200',
  paused: 'bg-slate-100 text-slate-600 border-slate-200',
  completed: 'bg-slate-50 text-slate-500 border-slate-200',
};

const STATUS_DOT: Record<ReservationStatus, string> = {
  active: 'bg-emerald-500',
  scheduled: 'bg-amber-500',
  paused: 'bg-slate-400',
  completed: 'bg-slate-300',
};

function formatRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU').format(amount) + ' ₽';
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ReservationTimeline: React.FC<ReservationTimelineProps> = ({
  reservations,
  clusters,
  departments,
  onUpdateStatus,
  onExtendDuration,
  onDeleteReservation,
  onNavigateToCatalog,
}) => {
  const [statusFilter, setStatusFilter] = useState<ReservationStatus | 'all'>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCliId, setExpandedCliId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const clusterById = useMemo(
    () => Object.fromEntries(clusters.map((c) => [c.id, c])),
    [clusters]
  );
  const deptById = useMemo(
    () => Object.fromEntries(departments.map((d) => [d.id, d])),
    [departments]
  );

  const summary = useMemo(() => {
    const activeList = reservations.filter((r) => r.status === 'active');
    // «зарезервировано GPU» — реальная занятость пула, не paused/completed
    const reservedGpus = reservations
      .filter((r) => r.status === 'active' || r.status === 'scheduled')
      .reduce((sum, r) => sum + r.gpuCount, 0);
    const activeVramGb = activeList.reduce((sum, r) => {
      const cluster = clusterById[r.clusterId];
      return sum + r.gpuCount * (cluster?.vramPerGpuGb ?? 0);
    }, 0);
    const totalCommittedRub = reservations.reduce(
      (sum, r) => sum + r.totalCostRub,
      0
    );

    return {
      activeCount: activeList.length,
      scheduledCount: reservations.filter((r) => r.status === 'scheduled').length,
      reservedGpus,
      activeVramGb,
      totalCommittedRub,
    };
  }, [reservations, clusterById]);

  const filteredReservations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reservations.filter((r) => {
      const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
      const matchesDept =
        departmentFilter === 'all' || r.departmentId === departmentFilter;
      const cluster = clusterById[r.clusterId];
      const matchesSearch =
        !q ||
        r.id.toLowerCase().includes(q) ||
        r.projectTitle.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        (cluster?.name.toLowerCase().includes(q) ?? false);
      return matchesStatus && matchesDept && matchesSearch;
    });
  }, [reservations, statusFilter, departmentFilter, searchQuery, clusterById]);

  const handleStatusChange = (id: string, nextStatus: ReservationStatus) => {
    const err = onUpdateStatus(id, nextStatus);
    setActionError(err);
  };

  const buildManifestSnippet = (res: ComputeReservation) => {
    const cluster = clusterById[res.clusterId];
    return `mws compute job submit \\
  --reservation-id "${res.id}" \\
  --cluster "${cluster?.name ?? res.clusterId}" \\
  --gpus ${res.gpuCount} \\
  --nvme-pvc "${res.nvmeStorageTb}Ti" \\
  --network "${cluster?.networkFabric ?? 'infiniband_400'}" \\
  --image "${res.dockerImage}" \\
  --priority "${res.priority}"`;
  };

  const handleCopyCli = async (res: ComputeReservation) => {
    const text = buildManifestSnippet(res);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(res.id);
      // короткий фидбек «Скопировано», потом сброс — без отдельной кнопки «готово»
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Activity className="w-3.5 h-3.5 text-slate-400" />
            <span>Активные задачи</span>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summary.activeCount}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Ещё {summary.scheduledCount} в очереди старта
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Zap className="w-3.5 h-3.5 text-slate-400" />
            <span>Зарезервировано ускорителей</span>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summary.reservedGpus} GPU
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Активная видеопамять: {summary.activeVramGb.toLocaleString('ru-RU')} ГБ
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Wallet className="w-3.5 h-3.5 text-slate-400" />
            <span>Объём бронирований</span>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatRub(summary.totalCommittedRub)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            По всем подразделениям МТС
          </p>
        </div>

        <div className="p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs text-slate-500">Быстрое распределение</p>
            <p className="text-sm font-medium text-slate-900 mt-1">
              Выделить новый GPU-слот
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToCatalog}
            className="mt-3 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#E30611] hover:bg-[#C5050F] rounded-lg transition-colors w-fit cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Новое бронирование
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['all', 'Все'],
              ['active', 'Активные'],
              ['scheduled', 'Ожидают старта'],
              ['paused', 'На паузе'],
              ['completed', 'Завершены'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по ID, проекту или инженеру..."
              className="pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 w-full sm:w-64"
            />
          </div>

          <select
            aria-label="Фильтр по подразделению"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600 cursor-pointer"
          >
            <option value="all">Все подразделения</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-700 font-semibold hover:underline cursor-pointer"
          >
            Скрыть
          </button>
        </div>
      )}

      {filteredReservations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Clock className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-900">
            Бронирования не найдены
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Попробуйте изменить статус фильтра или создайте новое бронирование GPU-кластера.
          </p>
          <button
            type="button"
            onClick={onNavigateToCatalog}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#E30611] hover:bg-[#C5050F] rounded-lg transition-colors cursor-pointer"
          >
            Перейти к выбору кластера
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
          {filteredReservations.map((res) => {
            const cluster = clusterById[res.clusterId];
            const dept = deptById[res.departmentId];
            const isCliOpen = expandedCliId === res.id;

            return (
              <div key={res.id} className="p-5 hover:bg-slate-50/70 transition-colors">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-slate-700">
                        {res.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[res.status]}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[res.status]}`}
                        />
                        {STATUS_LABELS[res.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{dept?.name ?? res.departmentId}</span>
                      {res.priority === 'high' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-700 font-medium">
                            Высокий SLA
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-base font-semibold text-slate-900 truncate">
                      {res.projectTitle}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="font-mono text-slate-800">
                        {cluster?.name ?? res.clusterId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-medium">
                        {res.gpuCount}× {cluster?.gpuModel ?? 'GPU'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{res.nvmeStorageTb} ТБ NVMe</span>
                      <span aria-hidden="true">·</span>
                      <span>{WORKLOAD_LABELS[res.workload]}</span>
                      <span aria-hidden="true">·</span>
                      <span>Инженер: {res.ownerName}</span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 lg:gap-6 shrink-0">
                    <div className="sm:text-right">
                      <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                        {formatRub(res.totalCostRub)}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {res.durationHours} ч · старт {formatDateTime(res.startAt)} ·{' '}
                        {TARIFF_CONFIG[res.tariffPlan].label}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(res.status === 'scheduled' || res.status === 'paused') && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(res.id, 'active')}
                          title="Запустить выделенные GPU"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Запустить
                        </button>
                      )}

                      {res.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(res.id, 'paused')}
                          title="Приостановить и временно освободить GPU"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Пауза
                        </button>
                      )}

                      {res.status !== 'completed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onExtendDuration(res.id, 24)}
                            title="Продлить бронь на 24 часа"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer tabular-nums"
                          >
                            +24 ч
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStatusChange(res.id, 'completed')}
                            title="Завершить и вернуть GPU в пул кластера"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5" />
                            Завершить
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCliId(isCliOpen ? null : res.id)
                        }
                        title="Показать команду запуска CLI"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors cursor-pointer ${
                          isCliOpen
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        CLI
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteReservation(res.id)}
                        title="Удалить запись"
                        aria-label={`Удалить бронирование ${res.id}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {isCliOpen && (
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-700">
                        Команда запуска задачи в MWS Compute CLI
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCli(res)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                      >
                        {copiedId === res.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Скопировано
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Копировать
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                      {buildManifestSnippet(res)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
