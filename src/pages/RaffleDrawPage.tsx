import { useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import SEO from '../components/SEO';
import RaffleDrum from '../components/RaffleDrum';
import { CAMPAIGN_CONFIG } from '../config/campaignConfig';

export default function RaffleDrawPage() {
  const [searchParams] = useSearchParams();
  const urlCid = searchParams.get('campaignId') || searchParams.get('campaign_id');
  const campaignId = urlCid ? Number(urlCid) : CAMPAIGN_CONFIG.campaignId;

  return (
    <>
      <SEO
        title="Живо теглене на томболата | Ен Такси 6106"
        description="Официално теглене на победител в томболата на Ен Такси 6106 чрез дигитален барабан."
        canonicalUrl="https://6106.bg/tombola/draw"
      />
      <main className="min-h-screen py-10 md:py-16 bg-gradient-to-b from-yellow-50 via-gray-50 to-white dark:from-gray-950 dark:via-slate-900 dark:to-black">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="mb-6">
            <Link
              to="/tombola"
              className="inline-flex items-center gap-2 text-sm font-semibold text-blue-950 dark:text-yellow-400 hover:underline"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Назад към страницата за томболата</span>
            </Link>
          </div>

          <div className="text-center mb-8">
            <span className="text-xs uppercase font-extrabold tracking-widest text-accent">
              Кампания #{campaignId} • {CAMPAIGN_CONFIG.prizeName}
            </span>
            <h1 className="text-3xl sm:text-4xl font-black text-blue-950 dark:text-white mt-2">
              Живо теглене на победител
            </h1>
          </div>

          <RaffleDrum campaignId={campaignId} />
        </div>
      </main>
    </>
  );
}
