import type { Metadata } from 'next';
import '../src/index.css';
import '../src/print.css';

export const metadata: Metadata = {
  title: 'Interview Study Plan',
  description: 'A focused Java full-stack and cloud interview study plan with progress tracking, notes, and editable answers.',
};

const themeScript = `
try {
  const saved = localStorage.getItem('study-plan-theme');
  if (saved) document.documentElement.dataset.theme = saved;
  else if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
} catch {}
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
