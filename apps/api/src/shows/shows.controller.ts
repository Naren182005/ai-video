import { Controller, Get, Header, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  movieShowsQuery,
  type CinemaShowtimes,
  type MovieShowsQuery,
  type SeatMap,
  type TonightShow,
  type ShowDetail,
} from '@cinekart/contracts';
import { Public } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ShowsService } from './shows.service';

@Public()
@Controller({ version: '1' })
export class ShowsController {
  constructor(private readonly shows: ShowsService) {}

  @Get('movies/:slug/shows')
  @Header('Cache-Control', 'public, max-age=30')
  showtimes(
    @Param('slug') slug: string,
    @Query(new ZodPipe(movieShowsQuery)) query: MovieShowsQuery,
  ): Promise<CinemaShowtimes[]> {
    return this.shows.showtimesForMovie(slug, query);
  }

  @Get('shows/tonight')
  @Header('Cache-Control', 'public, max-age=30')
  tonight(@Query('city') city = 'bengaluru'): Promise<TonightShow[]> {
    return this.shows.tonight(city);
  }

  @Get('shows/:id')
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<ShowDetail> {
    return this.shows.detail(id);
  }

  /** Never cached: availability changes every second during a rush. */
  @Get('shows/:id/seatmap')
  @Header('Cache-Control', 'no-store')
  seatMap(@Param('id', ParseUUIDPipe) id: string): Promise<SeatMap> {
    return this.shows.seatMap(id);
  }
}
