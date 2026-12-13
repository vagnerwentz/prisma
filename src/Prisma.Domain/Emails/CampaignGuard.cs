namespace Prisma.Domain.Emails;

/// <summary>
/// Um e-mail de conta (confirmação) é parte do serviço contratado; um de relacionamento ("sentimos sua falta") é opcional
/// para a pessoa e só sai com o descadastro à mão dela (docs/admin-email.md, seção 4).
/// </summary>
public enum CampaignCategory
{
    Account,
    Relationship,
}

public static class CampaignCategoryRules
{
    /// <summary>
    /// A pessoa pode deixar de receber? Só o de relacionamento: a confirmação do e-mail e a senha são o serviço que ela pediu. É
    /// a única definição disso; o disparo, a fila e as telas perguntam aqui.
    /// </summary>
    public static bool CanOptOut(this CampaignCategory category) => category == CampaignCategory.Relationship;

    /// <summary>
    /// Para quem grava ou lê uma recusa: uma categoria que a pessoa não pode recusar nunca tem recusa, e quem chega aqui com ela errou.
    /// Falhar alto é melhor do que gravar uma linha que nada lê.
    /// </summary>
    public static void RequireOptOut(this CampaignCategory category)
    {
        if (!category.CanOptOut())
            throw new ArgumentException($"A categoria {category} não pode ser recusada.", nameof(category));
    }
}

/// <summary>
/// As travas de um disparo, na ordem em que o dono as encontra: o modelo pode sair?, há alguém?, cabe no teto?, a contagem que
/// ele viu ainda vale? Devolve o número de pessoas que vão receber.
/// </summary>
public static class CampaignGuard
{
    public static Result<int> Check(CampaignCategory category, bool unsubscribeAvailable, int eligible, int expected, int cap)
    {
        if (category.CanOptOut() && !unsubscribeAvailable)
            return new Error(ErrorType.Validation,
                "Este e-mail ainda não pode ser enviado: falta o link para a pessoa deixar de receber.", "UnsubscribeRequired");

        if (eligible == 0)
            return new Error(ErrorType.Validation, "Ninguém no público escolhido.", "NoRecipients");

        if (eligible > cap)
            return new Error(ErrorType.Validation,
                $"O público tem {eligible} pessoas e o limite por disparo é {cap}.", "TooManyRecipients");

        // A contagem muda entre olhar e enviar (alguém confirmou, outro disparo saiu): o envio recusa em vez de mandar a mais.
        if (eligible != expected)
            return new Error(ErrorType.Conflict,
                $"O público mudou: agora são {eligible} pessoas. Confira e envie de novo.", "AudienceChanged");

        return eligible;
    }
}
