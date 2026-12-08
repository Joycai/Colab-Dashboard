import type { Metadata } from 'next';
import { ConsoleShell } from '@/components/layout/console-shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Colab Dashboard · 本地算力与实例控制台',
  description:
    '用于本地管理 Google Colab CLI 状态、OAuth 认证、算力积分与运行实例的控制台。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <ConsoleShell>{children}</ConsoleShell>
      </body>
    </html>
  );
}
