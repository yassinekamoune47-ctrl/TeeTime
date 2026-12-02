export function tournamentDateIssues(start: number, opens: number, closes: number, now: number | null = Date.now()) {
  return {
    start: now !== null && start <= now ? 'mvpForm.futureTournamentDate' : undefined,
    closes: now !== null && closes <= now ? 'mvpForm.futureClosingDate'
      : opens >= closes ? 'mvpForm.closingAfterOpening'
      : closes > start ? 'mvpForm.closingByStart'
      : undefined,
  };
}
