import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { listMoviesQuery, type ListMoviesQuery, type MovieDetail, type MovieFacets, type MovieSummary } from '@cinekart/contracts';
import { Public } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { CatalogService } from './catalog.service';

@Public()
@Controller({ path: 'movies', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  list(@Query(new ZodPipe(listMoviesQuery)) query: ListMoviesQuery): Promise<MovieSummary[]> {
    return this.catalog.list(query);
  }

  @Get('facets')
  @Header('Cache-Control', 'public, max-age=300')
  facets(): Promise<MovieFacets> {
    return this.catalog.facets();
  }

  @Get(':slug/similar')
  @Header('Cache-Control', 'public, max-age=300')
  similar(@Param('slug') slug: string): Promise<MovieSummary[]> {
    return this.catalog.similar(slug);
  }

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  get(@Param('slug') slug: string): Promise<MovieDetail> {
    return this.catalog.bySlug(slug);
  }
}
