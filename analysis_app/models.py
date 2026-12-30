from django.db import models
from django.contrib.auth import get_user_model

User = get_user_model()


class UnemploymentDataset(models.Model):
    """Stores uploaded India unemployment CSVs gated behind user sign-in."""

    STATUS_CHOICES = [
        ("awaiting_approval", "Awaiting Approval"),
        ("analyzed", "Analyzed"),
    ]

    name = models.CharField(max_length=160)
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="unemployment_datasets")
    csv_file = models.FileField(upload_to="datasets/")
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="awaiting_approval")
    inspection_report = models.JSONField(default=dict, blank=True)
    analysis_summary = models.JSONField(default=dict, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-uploaded_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.get_status_display()})"
