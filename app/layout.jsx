import './globals.css';

export const metadata = {
  title: 'PDF to Markdown Converter',
  description:
    'Convert PDF documents to clean Markdown directly in the browser. File access via picker, drag & drop, or the File System Access API.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
