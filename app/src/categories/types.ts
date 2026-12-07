import type { ComponentType } from 'react';
import type { Locale, MessageKey, Translate } from '../i18n/messages';
import type { TutorialBridge } from '../onboarding';

export interface CategoryScreenProps {
  t: Translate;
  locale: Locale;
  tutorial?: TutorialBridge;
  confirmNavigation?: (proceed: () => void) => void;
  /** Current sub-route inside the category (e.g. "analysis"); owned by the shell's URL. */
  section?: string;
  onSectionChange?: (section: string) => void;
}
// The shell knows presentation metadata, not a category's domain or storage schema.
export interface CategoryModule {
  id: string;
  name: MessageKey;
  description: MessageKey;
  openLabel: MessageKey;
  Icon: ComponentType;
  Screen: ComponentType<CategoryScreenProps>;
  /** Valid sub-routes; the first is the default. */
  sections?: readonly string[];
}
