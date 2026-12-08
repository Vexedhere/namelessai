export type Preferences = {
  density: 'comfortable' | 'compact';
  textSize: 'small' | 'normal' | 'large';
  contentWidth: 'standard' | 'wide' | 'full';
  codeWrap: boolean;
  animations: boolean;
  enterToSend: boolean;
  showTips: boolean;
  developerMode: boolean;
  customInstructions: string;
};
