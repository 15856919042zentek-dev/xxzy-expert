import { submitOpinion } from "../../../services/api";
import type { ExpertOpinionInput } from "../../../types/contracts";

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
    } as ExpertOpinionInput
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

    await submitOpinion(this.data.id, form);
    wx.showToast({ title: "会诊建议已提交" });
    wx.navigateBack();
  }
});
