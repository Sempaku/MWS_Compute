import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Layers,
  Menu,
  RotateCcw,
  Server,
  X,
} from 'lucide-react';
import { ReservationTimeline } from './components/BookingManager/ReservationTimeline';
import { ClusterAllocator } from './components/ComputeCatalog/ClusterAllocator';
import { DepartmentQuotasView } from './components/Quotas/DepartmentQuotasView';
import {
  calculateReservationPricing,
  INITIAL_RESERVATIONS,
  MTS_CLUSTERS,
  MTS_DEPARTMENTS,
} from './data/mtsClusters';
import {
  ComputeReservation,
  NewBookingPayload,
  ReservationStatus,
} from './types/compute';

type WorkspaceTab = 'catalog' | 'bookings' | 'quotas';

const STORAGE_KEY = 'mws_ai_compute_reservations_v1';

export default function App() {
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>(() => {
    // при открытии читаем hash — можно скинуть ссылку сразу на «брони» или «квоты»
    const hash = window.location.hash.replace('#', '');
    return hash === 'bookings' || hash === 'quotas' ? hash : 'catalog';
  });

  const setActiveTab = (tab: WorkspaceTab) => {
    setActiveTabState(tab);
    // hash без перезагрузки страницы; для каталога очищаем, чтобы URL был чистым
    window.location.hash = tab === 'catalog' ? '' : `#${tab}`;
  };

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [reservations, setReservations] = useState<ComputeReservation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // массива достаточно: пустой [] валиден, иначе после удаления всех броней снова подтянулись бы демо
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // подстраховка на битый JSON в localStorage 
    }
    return INITIAL_RESERVATIONS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reservations));
    } catch {
      // квота/приватный режим 
    }
  }, [reservations]);

  const totalPoolSummary = useMemo(() => {
    const totalGpus = MTS_CLUSTERS.reduce((sum, c) => sum + c.totalGpus, 0);
    // paused/completed GPU уже в пуле — слоты не занимают
    const busyGpus = reservations
      .filter((r) => r.status === 'active' || r.status === 'scheduled')
      .reduce((sum, r) => sum + r.gpuCount, 0);
    const activeCount = reservations.filter((r) => r.status === 'active').length;
    return {
      totalGpus,
      freeGpus: Math.max(0, totalGpus - busyGpus),
      activeCount,
    };
  }, [reservations]);

  const handleCreateReservation = (payload: NewBookingPayload) => {
    const cluster = MTS_CLUSTERS.find((c) => c.id === payload.clusterId);
    if (!cluster) return;

    const pricing = calculateReservationPricing(
      cluster,
      payload.gpuCount,
      payload.nvmeStorageTb,
      payload.durationHours,
      payload.tariffPlan
    );

    const startDate = new Date(payload.startAt);
    const now = new Date();
    // старт больше чем через 30 мин — «ожидает», иначе считаем бронь уже активной
    const initialStatus: ReservationStatus =
      !Number.isNaN(startDate.getTime()) && startDate.getTime() > now.getTime() + 1800_000
        ? 'scheduled'
        : 'active';

    // номер из max суффикса, не из length — после удалений length дал бы дубли RES-…
    let maxSuffix = 845;
    for (const r of reservations) {
      const m = r.id.match(/^RES-\d{4}-(\d+)$/);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > maxSuffix) maxSuffix = n;
      }
    }
    const nextNum = maxSuffix + 1;
    const newItem: ComputeReservation = {
      id: `RES-2026-${String(nextNum).padStart(4, '0')}`,
      projectTitle: payload.projectTitle,
      clusterId: payload.clusterId,
      departmentId: payload.departmentId,
      ownerName: payload.ownerName,
      workload: payload.workload,
      gpuCount: payload.gpuCount,
      nvmeStorageTb: payload.nvmeStorageTb,
      tariffPlan: payload.tariffPlan,
      startAt: payload.startAt,
      durationHours: payload.durationHours,
      hourlyTotalRub: pricing.hourlyTotalRub,
      totalCostRub: pricing.totalCostRub,
      status: initialStatus,
      createdAt: new Date().toISOString(),
      dockerImage: payload.dockerImage,
      priority: payload.priority,
    };

    setReservations((prev) => [newItem, ...prev]);
  };

  const handleUpdateStatus = (
    id: string,
    nextStatus: ReservationStatus
  ): string | null => {
    const target = reservations.find((r) => r.id === id);
    if (!target) return null;

    if (nextStatus === 'active' && target.status !== 'active') {
      // на паузе слот освобождали — перед стартом снова кластер и квота отдела
      const cluster = MTS_CLUSTERS.find((c) => c.id === target.clusterId);
      if (cluster) {
        const occupied = reservations
          .filter(
            (r) =>
              r.id !== id &&
              r.clusterId === cluster.id &&
              (r.status === 'active' || r.status === 'scheduled')
          )
          .reduce((sum, r) => sum + r.gpuCount, 0);
        const free = cluster.totalGpus - occupied;
        if (target.gpuCount > free) {
          return `Невозможно возобновить ${target.id}: в кластере ${cluster.name} свободно ${free} GPU из требуемых ${target.gpuCount}.`;
        }
      }

      const dept = MTS_DEPARTMENTS.find((d) => d.id === target.departmentId);
      if (dept) {
        const deptOccupied = reservations
          .filter(
            (r) =>
              r.id !== id &&
              r.departmentId === target.departmentId &&
              (r.status === 'active' || r.status === 'scheduled')
          )
          .reduce((sum, r) => sum + r.gpuCount, 0);
        const projected = deptOccupied + target.gpuCount;
        if (projected > dept.maxGpuQuota) {
          return `Невозможно возобновить ${target.id}: превышена квота подразделения «${dept.name}» (${projected} из ${dept.maxGpuQuota} GPU).`;
        }
      }
    }

    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: nextStatus } : r))
    );
    return null;
  };

  const handleExtendDuration = (id: string, extraHours: number) => {
    setReservations((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        // 2160 ч — потолок продления (~90 суток), дальше в демо не наращиваем
        const nextDuration = Math.min(2160, r.durationHours + extraHours);
        return {
          ...r,
          durationHours: nextDuration,
          totalCostRub: Math.round(r.hourlyTotalRub * nextDuration),
        };
      })
    );
  };

  const handleDeleteReservation = (id: string) => {
    setReservations((prev) => prev.filter((r) => r.id !== id));
  };

  const handleResetDemoData = () => {
    setReservations(INITIAL_RESERVATIONS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_RESERVATIONS));
  };

  const tabMeta: Record<
    WorkspaceTab,
    { title: string; breadcrumb: string; subtitle: string }
  > = {
    catalog: {
      title: 'Каталог кластеров и конфигуратор',
      breadcrumb: 'MWS Cloud AI / Каталог мощностей',
      subtitle:
        'Выбор GPU-кластеров ЦОД МТС, проверка квот подразделения и динамический расчёт стоимости.',
    },
    bookings: {
      title: 'Очередь и управление бронированиями',
      breadcrumb: 'MWS Cloud AI / Очередь задач',
      subtitle:
        'Запуск, приостановка, продление слотов и освобождение видеокарт в общий пул.',
    },
    quotas: {
      title: 'Квоты и бюджеты подразделений',
      breadcrumb: 'MWS Cloud AI / Квоты отделов',
      subtitle:
        'Контроль лимитов GPU и расходов по центрам финансовой ответственности экосистемы МТС.',
    },
  };

  const navItems: {
    id: WorkspaceTab;
    label: string;
    icon: typeof Server;
    count?: number;
  }[] = [
    { id: 'catalog', label: 'Каталог кластеров', icon: Server },
    {
      id: 'bookings',
      label: 'Мои бронирования',
      icon: CalendarClock,
      count: reservations.length,
    },
    { id: 'quotas', label: 'Квоты отделов', icon: Building2 },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-slate-950 border-r border-slate-800 sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-800">
          <div className="w-7 h-7 rounded-lg bg-[#E30611] flex items-center justify-center text-white shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            MWS Compute
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#E30611]' : 'text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>Свободный пул</span>
              <span className="font-mono tabular-nums text-white font-medium">
                {totalPoolSummary.freeGpus} / {totalPoolSummary.totalGpus} GPU
              </span>
            </div>
            <div className="flex justify-between">
              <span>Активные задачи</span>
              <span className="font-mono tabular-nums text-white font-medium">
                {totalPoolSummary.activeCount}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetDemoData}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить демо-данные
          </button>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 bg-slate-950 h-full border-r border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-base font-bold text-white">
                MWS Compute
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Закрыть меню"
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer transition-colors ${
                      active
                        ? 'bg-white/10 text-white'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 ${
                          active ? 'text-[#E30611]' : 'text-slate-500'
                        }`}
                      />
                      {item.label}
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  handleResetDemoData();
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Сбросить демо-данные
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть меню"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs sm:text-sm text-slate-500 truncate">
              {tabMeta[activeTab].breadcrumb}
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 tabular-nums">
              Свободно {totalPoolSummary.freeGpus} GPU
            </span>
            {activeTab !== 'catalog' && (
              <button
                type="button"
                onClick={() => setActiveTab('catalog')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#E30611] hover:bg-[#C5050F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Новое бронирование
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
              {tabMeta[activeTab].title}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {tabMeta[activeTab].subtitle}
            </p>
          </div>

          {activeTab === 'catalog' && (
            <ClusterAllocator
              clusters={MTS_CLUSTERS}
              departments={MTS_DEPARTMENTS}
              reservations={reservations}
              onCreateReservation={handleCreateReservation}
              onNavigateToBookings={() => setActiveTab('bookings')}
            />
          )}

          {activeTab === 'bookings' && (
            <ReservationTimeline
              reservations={reservations}
              clusters={MTS_CLUSTERS}
              departments={MTS_DEPARTMENTS}
              onUpdateStatus={handleUpdateStatus}
              onExtendDuration={handleExtendDuration}
              onDeleteReservation={handleDeleteReservation}
              onNavigateToCatalog={() => setActiveTab('catalog')}
            />
          )}

          {activeTab === 'quotas' && (
            <DepartmentQuotasView
              departments={MTS_DEPARTMENTS}
              reservations={reservations}
              onBookForDepartment={() => setActiveTab('catalog')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
