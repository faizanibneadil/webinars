import type { MetadataRoute } from 'next'

import { site } from '@/lib/site'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${site.url}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${site.url}/signup`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${site.url}/become-a-teacher`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${site.url}/login`, changeFrequency: 'monthly', priority: 0.4 },
  ]
}
