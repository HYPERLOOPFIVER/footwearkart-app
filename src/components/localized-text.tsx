import { Children } from 'react';
import { Text as NativeText, type TextProps } from 'react-native';
import { useLanguage } from '@/components/language-context';

export function LocalizedText({ children, ...props }: TextProps) {
  const { translate } = useLanguage();
  const content = Children.map(children, (child) => typeof child === 'string' ? translate(child) : child);
  return <NativeText {...props}>{content}</NativeText>;
}
