import { notFound } from 'next/navigation';
import { featureNames } from '../../../../lib/publicSite';
import Guide, { guideMetadata } from '../../Guide';

async function feature(params) {
  const { slug } = await params;
  if (!Object.hasOwn(featureNames, slug)) notFound();
  return slug;
}

export async function generateMetadata({ params }) {
  return guideMetadata(await feature(params));
}

export default async function Feature({ params }) {
  return <Guide slug={await feature(params)} />;
}
