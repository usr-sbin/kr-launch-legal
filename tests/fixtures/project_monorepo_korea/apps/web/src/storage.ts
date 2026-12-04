// TODO: 나중에 GA_MEASUREMENT_ID 붙이기
/*
 * stripe.checkout.sessions 연동은 3차 스프린트 검토
 * OPENAI_API_KEY 도 추후 검토
 */
import { YouTubeEmbed } from '@next/third-parties/google';

export const S3_CONFIG = {
  region: 'ap-northeast-2',
  bucket: process.env.AWS_S3_BUCKET,
};

export { YouTubeEmbed };
