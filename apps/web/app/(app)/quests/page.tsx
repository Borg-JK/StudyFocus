import { QuestList } from '@/components/quests/QuestList';
import { PageHeader } from '@/components/ui/PageHeader';

export default function Page() {
  return (
    <>
      <PageHeader
        title="Quests"
        description="Small goals with a reward. Study time counts toward several."
      />
      <QuestList />
    </>
  );
}
