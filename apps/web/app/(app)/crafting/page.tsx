import { CraftingScreen } from '@/components/crafting/CraftingScreen';
import { PageHeader } from '@/components/ui/PageHeader';

export default function Page() {
  return (
    <>
      <PageHeader
        title="Crafting"
        description="Turn what you gather into materials, food and furniture."
      />
      <CraftingScreen />
    </>
  );
}
