import React, { useMemo } from 'react';
import { ComputeReservation, DepartmentQuota } from '../../types/compute';

interface DepartmentQuotasViewProps {
  departments: DepartmentQuota[];
  reservations: ComputeReservation[];
  onBookForDepartment: () => void;
}

function formatRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU').format(amount) + ' ₽';
}

export const DepartmentQuotasView: React.FC<DepartmentQuotasViewProps> = ({
  departments,
  reservations,
  onBookForDepartment,
}) => {
  // строки таблицы из props — любое изменение броней в App сразу отражается здесь
  const rows = useMemo(() => {
    return departments.map((dept) => {
      const deptBookings = reservations.filter((r) => r.departmentId === dept.id);
      const activeOrScheduledGpus = deptBookings
        .filter((r) => r.status === 'active' || r.status === 'scheduled')
        .reduce((sum, r) => sum + r.gpuCount, 0);
      const totalSpend = deptBookings.reduce((sum, r) => sum + r.totalCostRub, 0);
      const activeJobs = deptBookings.filter((r) => r.status === 'active').length;
      // progress-bar не раздуваем выше 100%, даже если квота формально уже перебита
      const gpuPct = Math.min(
        100,
        Math.round((activeOrScheduledGpus / dept.maxGpuQuota) * 100)
      );
      const budgetPct = Math.min(
        100,
        Math.round((totalSpend / dept.monthlyBudgetRub) * 100)
      );

      return {
        dept,
        activeOrScheduledGpus,
        totalSpend,
        activeJobs,
        gpuPct,
        budgetPct,
      };
    });
  }, [departments, reservations]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Лимиты и квоты подразделений МТС
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Показатели пересчитываются автоматически при создании, паузе или завершении бронирований.
          </p>
        </div>
        <button
          type="button"
          onClick={onBookForDepartment}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#E30611] hover:bg-[#C5050F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Выделить мощность
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                <th className="py-3.5 px-5">Подразделение</th>
                <th className="py-3.5 px-4">ЦФО</th>
                <th className="py-3.5 px-4">Руководитель</th>
                <th className="py-3.5 px-4 text-right">Активные задачи</th>
                <th className="py-3.5 px-4">Квота GPU</th>
                <th className="py-3.5 px-5">Месячный бюджет</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {rows.map(
                ({
                  dept,
                  activeOrScheduledGpus,
                  totalSpend,
                  activeJobs,
                  gpuPct,
                  budgetPct,
                }) => (
                  <tr
                    key={dept.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-4 px-5 font-medium text-slate-900">
                      {dept.name}
                    </td>
                    <td className="py-4 px-4 font-mono text-xs text-slate-500">
                      {dept.costCenterCode}
                    </td>
                    <td className="py-4 px-4 text-slate-600 text-xs">
                      {dept.leadEngineer}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-slate-900">
                      {activeJobs}
                    </td>
                    <td className="py-4 px-4 min-w-44">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-mono tabular-nums text-slate-900 font-medium">
                          {activeOrScheduledGpus} / {dept.maxGpuQuota} GPU
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {gpuPct}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${
                            gpuPct >= 90
                              ? 'bg-red-600'
                              : gpuPct >= 65
                              ? 'bg-amber-500'
                              : 'bg-slate-800'
                          }`}
                          style={{ width: `${gpuPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-4 px-5 min-w-52">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-mono tabular-nums text-slate-900 font-medium">
                          {formatRub(totalSpend)}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          из {formatRub(dept.monthlyBudgetRub)} ({budgetPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${
                            budgetPct >= 90
                              ? 'bg-red-600'
                              : budgetPct >= 65
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                          }`}
                          style={{ width: `${budgetPct}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
