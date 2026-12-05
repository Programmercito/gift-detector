import { SimulatedChatScheduler } from './SimulatedChatScheduler';

export class CompetitionMode {
    private readonly normalizedNames: string[];

    constructor(
        private readonly scheduler: SimulatedChatScheduler,
        names: string[],
        private readonly pauseSeconds: number,
    ) {
        this.normalizedNames = names.map(name => name.toLowerCase());
    }

    handleChat(sender: string, text: string, durationSeconds: number): Promise<void> | undefined {
        const normalizedText = text.toLowerCase();
        if (!this.normalizedNames.some(name => normalizedText.includes(name))) return undefined;

        this.scheduler.pauseForRealEvent(this.pauseSeconds);
        console.info(`[competencia] comentario real de ${sender}; simulacion pausada ${this.pauseSeconds}s`);
        return this.scheduler.sendRealMessage(sender, text, durationSeconds);
    }
}
