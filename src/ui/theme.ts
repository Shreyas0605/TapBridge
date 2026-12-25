import { StyleSheet } from 'react-native';

export const C = {
  bg: '#101312',
  card: '#1A1F1D',
  line: '#2C3330',
  text: '#F4F6F2',
  dim: '#A6B0AA',
  go: '#FFB627',
  onGo: '#1A1300',
  stop: '#D92D3A',
  ok: '#5BD19A',
};

export const S = StyleSheet.create({
  title: { color: C.text, fontSize: 28, lineHeight: 38, fontWeight: '700' },
  head: { color: C.text, fontSize: 19, lineHeight: 28, fontWeight: '600' },
  body: { color: C.dim, fontSize: 16, lineHeight: 25 },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 18 },
  input: {
    backgroundColor: C.card,
    color: C.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
  },
});
