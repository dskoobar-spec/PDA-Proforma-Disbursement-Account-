import { Anchor, Lock, PenLine, ShieldCheck } from 'lucide-react';
import type { AccessRole, WorkbookTab } from '../lib/types';

interface TopBarProps {
  brandName: string;
  role: AccessRole;
  activeTab: WorkbookTab;
  onSelectTab: (tab: WorkbookTab) => void;
  onRoleChange: (role: AccessRole) => void;
}

const BASE_NAV_ITEMS: Array<{ id: WorkbookTab; label: string }> = [
  { id: 'port_tariffs', label: 'Portuarios' },
  { id: 'agency', label: 'Agenciamiento' },
  { id: 'husbandry', label: 'Husbandry' },
  { id: 'crew_change', label: 'Crew Change' },
  { id: 'cls_tariffs', label: 'Tarifas CLS' },
];

export function TopBar({
  brandName,
  role,
  activeTab,
  onSelectTab,
  onRoleChange,
}: TopBarProps) {
  const navItems =
    role === 'public'
      ? BASE_NAV_ITEMS
      : [
          ...BASE_NAV_ITEMS,
          { id: 'pda_calculator' as WorkbookTab, label: 'PDA' },
          { id: 'pda_control' as WorkbookTab, label: 'Control PDA' },
        ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070B10]/92 backdrop-blur-md print:hidden">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 md:gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('port_tariffs')}
          className="flex items-center gap-2 text-white hover:text-[#D5B26E] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
        >
          <Anchor className="h-5 w-5 text-[#C6A15B] shrink-0" aria-hidden="true" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight whitespace-nowrap">
            {brandName}
          </span>
        </button>

        {/* Zone 2: Clean Sheet Navigation */}
        <nav
          aria-label="Hojas del tarifario"
          className="hidden lg:flex items-center gap-5 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap cursor-pointer border-b-2 ${
                  active
                    ? 'border-[#C6A15B] text-white'
                    : 'border-transparent text-[#8FA0B5] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Compact Role Selector */}
        <div className="flex items-center shrink-0">
          <div className="relative inline-flex items-center">
            <span className="pointer-events-none absolute left-2.5 flex items-center">
              {role === 'admin' ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#070B10]" aria-hidden="true" />
              ) : role === 'user' ? (
                <PenLine className="h-3.5 w-3.5 text-white" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" />
              )}
            </span>
            <select
              id="role-selector"
              aria-label="Cambiar nivel de acceso"
              value={role}
              onChange={(e) => onRoleChange(e.target.value as AccessRole)}
              className={`appearance-none rounded-lg pl-8 pr-7 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus:outline-none ${
                role === 'admin'
                  ? 'bg-[#C6A15B] text-[#070B10] hover:bg-[#D5B26E]'
                  : role === 'user'
                    ? 'bg-[#2563EB] text-white hover:bg-[#3B82F6]'
                    : 'bg-white/10 text-white border border-white/15 hover:bg-white/15'
              }`}
            >
              <option value="public" className="bg-[#0C131D] text-white">
                Vista Pública
              </option>
              <option value="user" className="bg-[#0C131D] text-white">
                Vista Usuario
              </option>
              <option value="admin" className="bg-[#0C131D] text-white">
                Administrador
              </option>
            </select>
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute right-2.5 text-[10px] ${
                role === 'admin' ? 'text-[#070B10]' : 'text-white/80'
              }`}
            >
              ▾
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
