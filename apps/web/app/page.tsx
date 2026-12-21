import { COINS_PER_STUDY_HOUR } from '@studyfocus/shared';

export default function Home() {
  return (
    <main>
      <h1>StudyFocus</h1>
      <p>One study hour is worth {COINS_PER_STUDY_HOUR} coins.</p>
    </main>
  );
}
