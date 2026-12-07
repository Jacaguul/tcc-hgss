const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api';

async function parseJsonResponse(response, url, fallbackError) {
  const rawText = await response.text();
  let data = null;

  try {
    data = rawText ? JSON.parse(rawText) : null;
  } catch {
    throw new Error(
      `Resposta não-JSON em ${url} (HTTP ${response.status}). Verifique se o Express está rodando na porta 3000 e se a rota existe.`
    );
  }

  if (!response.ok) {
    throw new Error(data?.erro || data?.message || fallbackError);
  }

  return data;
}

export async function cadastrarUsuario(dadosUsuario) {
  const url = `${API_BASE_URL}/usuarios`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(dadosUsuario),
    });

    return await parseJsonResponse(response, url, 'Erro ao criar usuário');
  } catch (error) {
    console.error('Erro no serviço de usuário:', error);
    throw error;
  }
}

export async function loginUsuario(credenciais) {
  const url = `${API_BASE_URL}/login`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credenciais),
    });

    return await parseJsonResponse(response, url, 'Erro ao realizar login');
  } catch (error) {
    console.error('Erro no serviço de login:', error);
    throw error;
  }
}