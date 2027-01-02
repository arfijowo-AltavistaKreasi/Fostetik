// Pengalihan permanen dari alamat workers.dev lama ke domain resmi.
// Pratinjau (hostname bukan workers.dev) tidak terpengaruh.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname === 'fostetik.arfijowo.workers.dev') {
      url.protocol = 'https:';
      url.hostname = 'fostetik.biz.id';
      return Response.redirect(url.toString(), 301);
    }

    return env.ASSETS.fetch(request);
  },
};