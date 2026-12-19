export class AliExpressPause extends Error {
  status: number;
  constructor(status: number) {
    super(status === 429
      ? 'AliExpress giới hạn lượt truy cập. Tạm dừng các link AliExpress trong đợt này.'
      : 'AliExpress từ chối truy cập hoặc yêu cầu xác minh. Tạm dừng các link AliExpress trong đợt này.');
    this.status = status;
  }
}

export function checkAccess(status: number, path = '', html = '') {
  if (status === 429) throw new AliExpressPause(429);
  if (status === 401 || status === 403 ||
      /\/(?:_____tmd_____|login|captcha|punish)(?:[/?#.]|$)/i.test(path) ||
      /<title[^>]*>\s*(?:captcha|access denied|security verification|verify your identity|just a moment)|\bid=["']J_MIDDLEWARE_FRAME_WIDGET["']/i.test(html)) {
    throw new AliExpressPause(403);
  }
}
