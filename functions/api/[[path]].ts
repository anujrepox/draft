import { handleApiEdgeRequest, type PagesContext } from '../_edge';

export const onRequest = (context: PagesContext): Promise<Response> => {
  return handleApiEdgeRequest(context);
};
