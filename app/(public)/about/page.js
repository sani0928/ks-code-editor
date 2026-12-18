import Guide, { guideMetadata } from '../Guide';

export const metadata = guideMetadata('about');

export default function About() {
  return <Guide slug="about" />;
}
