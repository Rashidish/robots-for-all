// Drive it with code (machines spec TI-16): a Machines topic's first Try it machine, for the code
// editor to show turning with the simulated micro:bit's motor. Only topics with a Try it on this
// site; small JSON, fetched when a lesson opens the editor with its machine.
import type { APIRoute, GetStaticPaths } from 'astro';
import { showDrafts } from '../../lessons/load';
import { topicTryIt, tryItTopics } from '../../tryit/load';

export const getStaticPaths: GetStaticPaths = () =>
  tryItTopics(showDrafts).flatMap((topic) => {
    const machine = topicTryIt(topic, showDrafts)?.machines[0];
    return machine ? [{ params: { topic }, props: { topic, machine } }] : [];
  });

export const GET: APIRoute = ({ props }) =>
  new Response(JSON.stringify(props), { headers: { 'content-type': 'application/json' } });
