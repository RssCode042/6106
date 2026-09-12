import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';

export interface SEOProps {
  title: string;
  description?: string;
  keywords?: string;
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: string;
  schema?: Record<string, unknown> | Array<Record<string, unknown>>;
}

const DEFAULT_DESCRIPTION = 'Поръчайте такси в Стара Загора бързо и лесно на 042 6106 или през мобилното ни приложение. Комфортни автомобили, изгодни тарифи и 24/7 обслужване.';
const DEFAULT_KEYWORDS = 'такси Стара Загора, поръчка на такси 042 6106, Ен Такси 6106, таксиметрови услуги, градски превоз, трансфер летище София, трансфер Бургас, евтино такси Стара Загора, такси приложение';
// Always read from env so staging builds and production never mix URLs
const SITE_URL = (import.meta.env.VITE_DOMAIN as string | undefined)?.replace(/;$/, '') || 'https://6106.bg';
// Use a raster image for og:image — SVG is not supported by Facebook / Twitter
const DEFAULT_OG_IMAGE = `${SITE_URL}/Ntaxi.webp`;
const DEFAULT_LOGO = `${SITE_URL}/assets/logo.svg`
// Main TaxiService and LocalBusiness JSON-LD schema
export const mainTaxiSchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'TaxiService',
      '@id': `${SITE_URL}/#taxiservice`,
      'name': 'Ен Такси Стара Загора 6106',
      'alternateName': ['Такси Стара Загора', 'Taxi 6106 Stara Zagora', 'Ен Такси 6106'],
      'url': SITE_URL,
      'image': DEFAULT_OG_IMAGE,
      'description': DEFAULT_DESCRIPTION,
      'provider': {
        '@id': `${SITE_URL}/#localbusiness`
      },
      'areaServed': [
        { '@type': 'City', 'name': 'Стара Загора' },
        { '@type': 'City', 'name': 'Казанлък' },
        { '@type': 'City', 'name': 'Раднево' },
        { '@type': 'City', 'name': 'Чирпан' },
        { '@type': 'City', 'name': 'София' },
        { '@type': 'City', 'name': 'Пловдив' },
        { '@type': 'City', 'name': 'Бургас' }
      ],
      'offers': {
        '@id': `${SITE_URL}/#taxirates`
      }
    },
    {
      '@type': 'LocalBusiness',
      '@id': `${SITE_URL}/#localbusiness`,
      'name': 'Ен Такси Стара Загора 6106',
      'url': SITE_URL,
      'telephone': '+359426106',
      'image': DEFAULT_OG_IMAGE,
      'logo': DEFAULT_LOGO,
      'priceRange': '€',
      'address': {
        '@type': 'PostalAddress',
        'addressLocality': 'Стара Загора',
        'addressRegion': 'Стара Загора',
        'postalCode': '6000',
        'addressCountry': 'BG'
      },
      'geo': {
        '@type': 'GeoCoordinates',
        'latitude': 42.4258,
        'longitude': 25.6342
      },
      'openingHoursSpecification': {
        '@type': 'OpeningHoursSpecification',
        'dayOfWeek': [
          'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'
        ],
        'opens': '00:00',
        'closes': '23:59'
      },
      'hasOfferCatalog': {
        '@type': 'OfferCatalog',
        '@id': `${SITE_URL}/#taxirates`,
        'name': 'Такси Тарифи Стара Загора',
        'itemListElement': [
          {
            '@type': 'Offer',
            'itemOffered': {
              '@type': 'Service',
              'name': 'Дневна тарифа (06:00 - 22:00)'
            },
            'priceSpecification': {
              '@type': 'UnitPriceSpecification',
              'price': '0.85',
              'priceCurrency': 'EUR',
              'unitText': 'км'
            }
          },
          {
            '@type': 'Offer',
            'itemOffered': {
              '@type': 'Service',
              'name': 'Нощна тарифа (22:00 - 06:00)'
            },
            'priceSpecification': {
              '@type': 'UnitPriceSpecification',
              'price': '0.95',
              'priceCurrency': 'EUR',
              'unitText': 'км'
            }
          }
        ]
      }
    }
  ]
};

export default function SEO({
  title,
  description = DEFAULT_DESCRIPTION,
  keywords = DEFAULT_KEYWORDS,
  canonicalUrl,
  ogImage = DEFAULT_OG_IMAGE,
  ogType = 'website',
  schema = mainTaxiSchema
}: SEOProps) {
  const { pathname } = useLocation();
  // Ако не е подаден специфичен URL, сглобяваме пълния адрес от текущия път
  // Ensure canonical always has trailing slash (matches IIS directory serving)
  const normalizedPath = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const currentCanonical = canonicalUrl || `${SITE_URL}${normalizedPath}`;
  const schemasToInject = Array.isArray(schema) ? schema : [schema];

  return (
    <Helmet>
      {/* Basic Metadata */}
      <title key="title">{title}</title>
      <meta key="description" name="description" content={description} />
      <meta key="keywords" name="keywords" content={keywords} />
      <meta key="robots" name="robots" content="index, follow, max-image-preview:large" />
      <meta key="language" name="language" content="Bulgarian" />
      {/* Динамичен Canonical URL */}
      <link key="canonical" rel="canonical" href={currentCanonical} />

      {/* Local Geo SEO Tags */}
      <meta key="geo-region" name="geo.region" content="BG-24" />
      <meta key="geo-placename" name="geo.placename" content="Stara Zagora" />
      <meta key="geo-position" name="geo.position" content="42.4258;25.6342" />
      <meta key="icbm" name="ICBM" content="42.4258, 25.6342" />

      {/* Open Graph Tags */}
      <meta key="og-site-name" property="og:site_name" content="Ен Такси Стара Загора 6106" />
      <meta key="og-title" property="og:title" content={title} />
      <meta key="og-description" property="og:description" content={description} />
      <meta key="og-type" property="og:type" content={ogType} />
      <meta key="og-url" property="og:url" content={currentCanonical} />
      <meta key="og-image" property="og:image" content={ogImage} />
      <meta key="og-image-width" property="og:image:width" content="1200" />
      <meta key="og-image-height" property="og:image:height" content="640" />
      <meta key="og-locale" property="og:locale" content="bg_BG" />

      {/* Twitter Cards */}
      <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
      <meta key="twitter-title" name="twitter:title" content={title} />
      <meta key="twitter-description" name="twitter:description" content={description} />
      <meta key="twitter-image" name="twitter:image" content={ogImage} />

      {/* Injected Schema.org JSON-LD */}
      {schemasToInject.map((s, idx) => (
        <script key={idx} type="application/ld+json">
          {JSON.stringify(s)}
        </script>
      ))}
    </Helmet>
  );
}