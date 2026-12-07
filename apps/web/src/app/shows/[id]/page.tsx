import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SeatExperience } from '@/components/SeatExperience';
import { api, ApiError, formatDay, formatTime } from '@/lib/api';

type Params = { id: string };

async function load(id: string) {
  try {
    return await Promise.all([api.show(id), api.seatMap(id)]);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const [show] = await load((await params).id);
  return { title: `Choose seats: ${show.movie.title}` };
}

export default async function ShowPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ seat?: string | string[] }> }) {
  const [show, seatMap] = await load((await params).id);

  const { seat } = await searchParams;
  return (
    <SeatExperience
      showId={show.id}
      demoCheckout={seatMap.demoCheckout}
      initialSeats={Array.isArray(seat) ? seat : seat ? [seat] : []}
      title={show.movie.title}
      subtitle={`${show.cinema.name} · ${show.screen.name} · ${formatDay(show.startsAt)}, ${formatTime(show.startsAt)} · ${show.format} · ${show.language}`}
      layout={seatMap.layout}
      prices={seatMap.prices}
      unavailable={seatMap.unavailable}
      videoSrc={show.movie.trailerHlsUrl}
    />
  );
}
