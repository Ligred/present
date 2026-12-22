/** Who is calling, as far as a verified token says. */
export interface Caller {
  id: string;
  isGuest: boolean;
  name: string;
  avatarUrl: string | null;
}
