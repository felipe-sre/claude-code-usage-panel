export type Language = 'en' | 'pt'

const en = {
  title: 'Tasks and quotas',
  commandDescription: 'Open the tasks and quotas panel',
  opened: 'Panel opened.',
  noTasks: 'No tasks in this session yet.',
  quota: 'Quota left',
  week: 'Week',
  tokensToday: 'Tokens today',
  total: 'Total',
  cache: 'Cache',
  otherModels: 'OpenCode other',
  spend: 'Estimated spend',
  claudeSession: 'Claude, session',
  ergoToday: 'Ergo, today',
  ergoMonth: 'Ergo, month',
  of: 'of',
  context: 'Claude context',
  used: 'Used',
  tokens: 'Tokens',
  thisSession: 'This session',
  ergoDaily: 'Ergo per day (US$)',
  peak: (peak: string, day: number, today: string) =>
    `Peak: ${peak} on day ${day}. Today: ${today}.`,
  ergoDailyAlt: 'Daily Ergo spend this month.',
  day: 'day',
  pace: (limit: string, perDay: string) => `pace to stay within ${limit}: ${perDay}/day`,
  split: "Today's token split",
  newTokens: (count: string) => `${count} new, cache excluded`,
  others: 'Other',
  failed: '(!) reading failed; showing the last good one.',
  refresh: 'Refresh',
  decimal: '.',
  million: 'M',
  thousand: 'K',
}

const pt: typeof en = {
  title: 'Tasks e cotas',
  commandDescription: 'Abre o painel de tasks e cotas',
  opened: 'Painel aberto.',
  noTasks: 'Nenhuma task nesta sessão ainda.',
  quota: 'Cota livre',
  week: 'Semana',
  tokensToday: 'Tokens hoje',
  total: 'Total',
  cache: 'Cache',
  otherModels: 'OpenCode outros',
  spend: 'Gasto estimado',
  claudeSession: 'Claude, sessão',
  ergoToday: 'Ergo, hoje',
  ergoMonth: 'Ergo, mês',
  of: 'de',
  context: 'Contexto do Claude',
  used: 'Usado',
  tokens: 'Tokens',
  thisSession: 'Esta sessão',
  ergoDaily: 'Ergo por dia (US$)',
  peak: (peak, day, today) => `Maior: ${peak} no dia ${day}. Hoje: ${today}.`,
  ergoDailyAlt: 'Gasto diário do Ergo no mês.',
  day: 'dia',
  pace: (limit, perDay) => `ritmo para caber em ${limit}: ${perDay}/dia`,
  split: 'Divisão dos tokens de hoje',
  newTokens: count => `${count} novos, sem contar o cache`,
  others: 'Outros',
  failed: '(!) leitura falhou; mostrando a última boa.',
  refresh: 'Atualizar',
  decimal: ',',
  million: ' mi',
  thousand: ' mil',
}

/** The panel's words and number formats in one language. */
export const textFor = (language: unknown) => {
  const words = language === 'pt' ? pt : en
  const fixed = (value: number, digits: number) =>
    value.toFixed(digits).replace('.', words.decimal)

  return {
    ...words,
    amount: (usd: number): string => fixed(usd, 2),
    compact: (count: number): string =>
      count >= 1e6
        ? `${fixed(count / 1e6, 1)}${words.million}`
        : count >= 1e3
          ? `${Math.round(count / 1e3)}${words.thousand}`
          : String(count),
  }
}
