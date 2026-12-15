// An Electronics topic's picture as its own file (electronics lab EL-19): the lab's parts library
// loads it only when the library is opened, and the service worker keeps it for offline use.
import type { APIRoute } from 'astro';
import { getTopics, topicPicture } from '../../../topics/load';

export async function getStaticPaths() {
  const topics = await getTopics('electronics');
  return topics
    .filter((topic) => topicPicture('electronics', topic.id))
    .map((topic) => ({ params: { id: topic.id } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(topicPicture('electronics', params.id ?? '') ?? '', {
    headers: { 'Content-Type': 'image/svg+xml' }
  });
