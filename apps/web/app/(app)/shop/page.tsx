import { PageHeader } from '@/components/ui/PageHeader';
import { BankGoods } from '@/components/shop/BankGoods';
import { ScreenTime } from '@/components/shop/ScreenTime';

export default function Page() {
  return (
    <>
      <PageHeader
        title="Bank"
        description="Tools, seeds and materials for the village, and screen time for later."
      />
      <div className="space-y-6">
        <BankGoods />
        <div className="card p-5 sm:p-6">
          <ScreenTime />
        </div>
      </div>
    </>
  );
}
