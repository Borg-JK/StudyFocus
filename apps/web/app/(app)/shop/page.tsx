import { PageHeader } from '@/components/ui/PageHeader';
import { ScreenTime } from '@/components/shop/ScreenTime';

export default function Page() {
  return (
    <>
      <PageHeader
        title="Bank"
        description="Spend coins on screen time. Buying and selling goods opens with the village."
      />
      <ScreenTime />
    </>
  );
}
