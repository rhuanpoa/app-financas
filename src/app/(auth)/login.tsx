import { useState } from 'react';
import { View } from 'react-native';

import { Botao, Campo, Tela, Texto } from '@/components/ui';
import { traduzirErroAuth } from '@/lib/erros-auth';
import { supabase } from '@/lib/supabase';
import { cores, espaco } from '@/theme';

export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function entrar() {
    setErro(null);
    setCarregando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setCarregando(false);
    if (error) setErro(traduzirErroAuth(error.message));
    // Com sucesso, o AuthProvider recebe a sessão e o layout leva para o Início.
  }

  return (
    <Tela style={{ justifyContent: 'center' }}>
      <View style={{ gap: espaco.xs }}>
        <Texto variante="titulo">Entrar</Texto>
        <Texto variante="legenda">Controle suas contas, gastos e investimentos.</Texto>
      </View>

      <Campo
        rotulo="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        placeholder="voce@exemplo.com"
      />
      <Campo
        rotulo="Senha"
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
        autoComplete="current-password"
        onSubmitEditing={entrar}
      />

      {erro && <Texto cor={cores.saida}>{erro}</Texto>}

      <Botao onPress={entrar} carregando={carregando} desabilitado={!email || !senha}>
        Entrar
      </Botao>
    </Tela>
  );
}

