import { spec } from '@/lib/publicApi';
export function GET() {
  return Response.json(spec());
}
