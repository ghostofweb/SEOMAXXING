import './globals.css'
import { site } from './project'

const title = 'SEOMAXXING | SEO that ships with your code'
const description =
  'Give your coding agent 18 technical SEO checks. Catch indexing mistakes, review fixes and verify the build before you deploy with the local SEOMAXXING MCP server.'
export const metadata = {
  metadataBase: new URL(site),
  title,
  description,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'SEOMAXXING',
    title,
    description,
    images: [
      { url: '/share.png', width: 1200, height: 630, alt: 'SEOMAXXING. SEO that ships with your code.' },
    ],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/share.png'] },
}
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
