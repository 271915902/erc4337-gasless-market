'use client';
import React from 'react';

/**
 * Button 组件：基础按钮，支持大小与风格变体。
 *
 * 函数级注释：
 * 该组件为项目的通用按钮封装，样式基于 Tailwind v4，
 * 用于替代早期集成的 shadcn/ui 的按钮用法，后续可按需扩展。
 */
export function Button({
  children,
  className,
  variant = 'default',
  size = 'md',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const variants = {
    default: 'bg-foreground text-background hover:opacity-90',
    outline:
      'border border-black/[.08] dark:border-white/[.145] hover:bg-black/[.04] dark:hover:bg-white/[.06]',
    ghost: 'hover:bg-black/[.04] dark:hover:bg-white/[.06]',
  } as const;
  const sizes = {
    sm: 'h-9 px-3 text-sm',
    md: 'h-10 px-4 text-sm',
    lg: 'h-12 px-5 text-base',
  } as const;

  const cls = [base, variants[variant], sizes[size], className].filter(Boolean).join(' ');

  return (
    <button className={cls} {...props}>
      {children}
    </button>
  );
}
