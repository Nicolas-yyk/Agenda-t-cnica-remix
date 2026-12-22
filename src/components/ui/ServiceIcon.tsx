import React from 'react';
import {
  Camera,
  DoorClosed,
  KeyRound,
  PhoneCall,
  ShieldAlert,
  Wrench,
  Zap,
} from 'lucide-react';

export function getServiceVisual(serviceName: string): {
  icon: React.ReactNode;
  tintClass: string;
} {
  const normalized = (serviceName || '').toLowerCase();

  if (normalized.includes('câmera') || normalized.includes('camera') || normalized.includes('cftv')) {
    return {
      icon: <Camera className="w-4 h-4" />,
      tintClass: 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA]',
    };
  }
  if (normalized.includes('portão') || normalized.includes('portao')) {
    return {
      icon: <DoorClosed className="w-4 h-4" />,
      tintClass: 'bg-sky-500/10 dark:bg-sky-400/15 text-sky-700 dark:text-sky-300',
    };
  }
  if (normalized.includes('cerca')) {
    return {
      icon: <Zap className="w-4 h-4" />,
      tintClass: 'bg-[#D97706]/10 dark:bg-amber-500/15 text-[#D97706] dark:text-amber-400',
    };
  }
  if (normalized.includes('alarme')) {
    return {
      icon: <ShieldAlert className="w-4 h-4" />,
      tintClass: 'bg-[#DC2626]/10 dark:bg-rose-500/15 text-[#DC2626] dark:text-rose-400',
    };
  }
  if (normalized.includes('interfone')) {
    return {
      icon: <PhoneCall className="w-4 h-4" />,
      tintClass: 'bg-[#16A34A]/10 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400',
    };
  }
  if (normalized.includes('acesso')) {
    return {
      icon: <KeyRound className="w-4 h-4" />,
      tintClass: 'bg-indigo-500/10 dark:bg-indigo-400/15 text-indigo-600 dark:text-indigo-300',
    };
  }

  return {
    icon: <Wrench className="w-4 h-4" />,
    tintClass: 'bg-[#EEF3FA] dark:bg-[#1D2D46] text-slate-600 dark:text-slate-300',
  };
}
