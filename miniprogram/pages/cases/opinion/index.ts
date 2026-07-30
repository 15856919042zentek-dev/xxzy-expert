import { submitOpinion } from "../../../services/api";
import type { ExpertOpinionInput } from "../../../types/contracts";
import { canStartAction, formatActionError } from "../../../utils/action-feedback";

type OpinionField = keyof ExpertOpinionInput;

Page({
  data: {
    id: "",
    form: {
      diagnosisSuggestion: "",
      examinationSuggestion: "",
      treatmentSuggestion: "",
      referralSuggestion: "",
      riskNotice: "",
      followUpSuggestion: ""
    } as ExpertOpinionInput,
    opinionSubmissionKey: "",
    submitting: false
  },
  onLoad(options) {
    const id = options["id"];
    if (typeof id === "string") {
      this.setData({ id });
    }
  },
  onFieldInput(event: WechatMiniprogram.Input) {
    const field = event.currentTarget.dataset.field as OpinionField;
    this.setData({
      [`form.${field}`]: event.detail.value
    });
  },
  async submit() {
    const form = this.data.form;
    if (!form.diagnosisSuggestion.trim() || !form.treatmentSuggestion.trim()) {
      wx.showToast({ title: "请填写诊断建议和治疗参考", icon: "none" });
      return;
    }

    if (!canStartAction(this.data.submitting)) return;
    const opinionSubmissionKey = this.data.opinionSubmissionKey || `opinion-${this.data.id}-${Date.now()}`;
    this.setData({ submitting: true, opinionSubmissionKey });
    try {
      await submitOpinion(this.data.id, form, opinionSubmissionKey);
      wx.showToast({ title: "会诊建议已提交" });
      wx.navigateBack();
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
