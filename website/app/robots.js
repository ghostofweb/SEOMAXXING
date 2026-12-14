import { site } from './project'
export default function robots() {
  return { rules: { userAgent: '*', allow: '/' }, sitemap: site + '/sitemap.xml' }
}
