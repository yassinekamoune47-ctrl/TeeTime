import { featureFlags } from '@/routes/feature-flags';
import Footer from '@/components/layout/Footer';
import Hero from '../components/Hero';
import FeaturedProductsSection from '../components/FeaturedProductsSection';
import GolfCoursesSection from '../components/GolfCoursesSection';
import MembershipPlansSection from '../components/MembershipPlansSection';
import NewsletterSection from '../components/NewsletterSection';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background">

      <main>
        <Hero />
        {featureFlags.shop && <FeaturedProductsSection />}
        {featureFlags.reservations && <GolfCoursesSection />}
        {featureFlags.memberships && <MembershipPlansSection />}
        {featureFlags.leCercle && <NewsletterSection />}
      </main>

      <Footer />
    </div>
  );
}
